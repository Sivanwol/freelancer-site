import { logger } from '@/lib/logger';

const REVALIDATE_SECONDS = 3600;
const TIMEOUT_MS = 8000;
/**
 * Public Soro embed id from `.env.example`. Image builds often run without
 * `SORO_EMBED_TOKEN`, and `generateStaticParams` still has to finish.
 * A non-empty env value overrides this id.
 */
const PUBLIC_EMBED_TOKEN = 'cba1e92c-70c0-4f06-9f93-6fc454e7a2d0';

export type SoroArticleMeta = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  date: string;
  isoDate: string;
  image: string | null;
};

type SoroArticle = SoroArticleMeta & {
  html: string;
};

function getSoroToken(): string {
  const configured = process.env.SORO_EMBED_TOKEN?.trim();
  return configured || PUBLIC_EMBED_TOKEN;
}

function isProductionBuild(): boolean {
  return process.env.NEXT_PHASE === 'phase-production-build';
}

function soroBase(): string {
  return `https://app.trysoro.com/api/embed/${getSoroToken()}`;
}

async function soroFetch(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Soro request failed for ${url}: ${message}`);
  }

  if (!response.ok) {
    throw new Error(`Soro request failed (${response.status}) for ${url}`);
  }

  return response.text();
}

function asArticleMeta(value: unknown): SoroArticleMeta | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const article = value as Record<string, unknown>;
  if (
    typeof article.id !== 'string' ||
    typeof article.title !== 'string' ||
    typeof article.slug !== 'string' ||
    typeof article.isoDate !== 'string'
  ) {
    return null;
  }

  return {
    id: article.id,
    title: article.title,
    slug: article.slug,
    excerpt: typeof article.excerpt === 'string' ? article.excerpt : '',
    date: typeof article.date === 'string' ? article.date : '',
    isoDate: article.isoDate,
    image: typeof article.image === 'string' && article.image.length > 0 ? article.image : null,
  };
}

type SoroArticlePage = {
  totalPages: number;
  articles: SoroArticleMeta[];
};

function parseArticlePage(bodyText: string, page: number): SoroArticlePage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Soro articles page ${page} was not JSON: ${message}`);
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray((parsed as { articles?: unknown }).articles) ||
    typeof (parsed as { totalPages?: unknown }).totalPages !== 'number' ||
    !Number.isInteger((parsed as { totalPages: number }).totalPages) ||
    (parsed as { totalPages: number }).totalPages < 0
  ) {
    throw new Error(`Soro articles page ${page} had an unexpected schema`);
  }

  const { totalPages, articles } = parsed as { totalPages: number; articles: unknown[] };
  return {
    totalPages,
    articles: articles.flatMap((item) => {
      const article = asArticleMeta(item);
      return article ? [article] : [];
    }),
  };
}

async function fetchArticlePage(page: number): Promise<SoroArticlePage> {
  const bodyText = await soroFetch(`${soroBase()}/articles?page=${page}`);
  return parseArticlePage(bodyText, page);
}

/** Keep the newest isoDate when Soro publishes the same slug more than once. */
export function dedupeArticlesBySlug(articles: readonly SoroArticleMeta[]): SoroArticleMeta[] {
  const bySlug = new Map<string, SoroArticleMeta>();

  for (const article of articles) {
    const current = bySlug.get(article.slug);
    if (!current || article.isoDate > current.isoDate) {
      bySlug.set(article.slug, article);
    }
  }

  return [...bySlug.values()].sort((left, right) => (left.isoDate < right.isoDate ? 1 : -1));
}

export function stripArticleScripts(html: string): string {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

export async function getSoroArticles(): Promise<SoroArticleMeta[]> {
  try {
    const first = await fetchArticlePage(1);
    const rest =
      first.totalPages > 1
        ? await Promise.all(
            Array.from({ length: first.totalPages - 1 }, (_, index) => fetchArticlePage(index + 2)),
          )
        : [];
    return dedupeArticlesBySlug([
      ...first.articles,
      ...rest.flatMap((page) => page.articles),
    ]);
  } catch (error) {
    // A Soro outage must not fail the image build. Runtime requests still throw
    // so ISR keeps the last successful page instead of caching an empty list.
    if (!isProductionBuild()) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('soro', 'Soro article list skipped during build', { error: message });
    return [];
  }
}

export async function getSoroArticleBySlug(slug: string): Promise<SoroArticle | null> {
  const url = `${soroBase()}/articles/${encodeURIComponent(slug)}`;

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        next: { revalidate: REVALIDATE_SECONDS },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Soro request failed for ${url}: ${message}`);
    }

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new Error(`Soro request failed (${response.status}) for ${url}`);
    }

    const bodyText = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyText);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Soro article ${slug} was not JSON: ${message}`);
    }

    const meta = asArticleMeta(parsed);
    if (!meta || typeof (parsed as { content?: unknown }).content !== 'string') {
      throw new Error(`Soro article ${slug} did not include valid metadata and HTML content`);
    }

    return {
      ...meta,
      html: stripArticleScripts((parsed as { content: string }).content),
    };
  } catch (error) {
    if (!isProductionBuild()) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('soro', 'Soro article skipped during build', { slug, error: message });
    return null;
  }
}
