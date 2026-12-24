import { Cart, Collection, Product } from "lib/types";
import { reshapeCart, reshapeProduct, reshapeProducts } from "./reshape";
import { FourthwallCart, FourthwallCollection, FourthwallOgImageResponse, FourthwallProduct, FourthwallShop } from "./types";

const API_URL = (process.env.NEXT_PUBLIC_FW_API_URL || 'https://storefront-api.fourthwall.com/v1').trim();
const STOREFRONT_TOKEN = (process.env.NEXT_PUBLIC_FW_STOREFRONT_TOKEN || '').trim();

// Next.js doesn't cache a response over 2 MB, and products with many variants add up quickly.
const PRODUCTS_PER_PAGE = 25;
// Ends the loop even if the API never reports a last page. 200 pages is 5,000 items.
const MAX_PRODUCT_PAGES = 200;

/**
 * Helpers
 */
class FourthwallError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function fourthwallGet<T>(
  url: string,
  query: Record<string, string | number | undefined>,
  options: RequestInit & { next?: NextFetchRequestConfig } = {}
): Promise<{ status: number; body: T }> {
  const constructedUrl = new URL(url);
  // add query parameters
  Object.keys(query).forEach((key) => {
    if (query[key] !== undefined) {
      constructedUrl.searchParams.append(key, query[key].toString());
    }
  });
  constructedUrl.searchParams.append('storefront_token', STOREFRONT_TOKEN);

  const { next, ...fetchOptions } = options;
  const result = await fetch(
    constructedUrl.toString(),
    {
      method: 'GET',
      ...fetchOptions,
      headers: {
        'Content-Type': 'application/json',
        ...fetchOptions.headers
      },
      next,
    }
  );

  const bodyRaw = await result.text();
  const body = JSON.parse(bodyRaw);

  if (result.status !== 200) {
    console.error({
      status: result.status,
      url: constructedUrl.toString(),
      body,
    });

    throw new FourthwallError("Failed to fetch from Fourthwall", result.status);
  }

  return {
    status: result.status,
    body,
  };
}

async function fourthwallPost<T>(url: string, data: any, options: RequestInit = {}): Promise<{ status: number; body: T }> {
  try {
    const result = await fetch(`${url}?storefront_token=${STOREFRONT_TOKEN}`, {
      method: 'POST',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      },
      body: JSON.stringify(data)
    });

    const bodyRaw = await result.text();
    const body = JSON.parse(bodyRaw);

    return {
      status: result.status,
      body
    };
  } catch (e) {
    throw {
      error: e,
      url,
      data
    };
  }
}

/**
 * Collection operations
 */
export async function getCollections(): Promise<Collection[]> {
  const res = await fourthwallGet<{ results: FourthwallCollection[] }>(
    `${API_URL}/collections`,
    {},
    { next: { revalidate: 3600 } }
  );

  return res.body.results.map((collection) => ({
    handle: collection.slug,
    title: collection.name,
    description: collection.description,
  }));
}

export async function getCollectionProducts({
  collection,
  currency,
  limit,
}: {
  collection: string;
  currency: string;
  limit?: number;
}): Promise<Product[]> {
  const products: Product[] = [];
  let page = 0;

  try {
    for (; page < MAX_PRODUCT_PAGES; page++) {
      const res = await fourthwallGet<{ results: FourthwallProduct[]; paging?: { hasNextPage: boolean } }>(
        `${API_URL}/collections/${collection}/products`,
        { currency, page, size: PRODUCTS_PER_PAGE },
        { next: { revalidate: 3600, tags: [`collection-${collection}`] } }
      );

      // Reshape before counting: bundles are skipped, so they mustn't use up the limit.
      products.push(...reshapeProducts(res.body.results));

      const isLastPage = !res.body.paging?.hasNextPage || res.body.results.length === 0;
      const hasEnough = limit !== undefined && products.length >= limit;
      if (isLastPage || hasEnough) {
        break;
      }
    }

    return products.slice(0, limit);
  } catch (e) {
    console.error(`Error fetching collection products for \`${collection}\`:`, e);
    // The collection doesn't exist.
    if (page === 0 && e instanceof FourthwallError && e.status === 404) {
      return [];
    }
    // Throw on anything else. An empty list would replace the cached page.
    throw e;
  }
}

/**
 * Product operations
 */
export async function getProduct({ handle, currency } : { handle: string, currency: string }): Promise<Product | undefined> {
  try {
    const res = await fourthwallGet<FourthwallProduct>(
      `${API_URL}/products/${handle}`,
      { currency },
      { next: { revalidate: 3600, tags: [`product-${handle}`] } }
    );

    return reshapeProduct(res.body);
  } catch (e) {
    if (e instanceof FourthwallError && e.status === 404) {
      return undefined;
    }
    throw e;
  }
}

/**
 * Cart operations
 */
export async function getCart(cartId: string | undefined, currency: string): Promise<Cart | undefined> {
  if (!cartId) {
    return undefined;
  }

  try {
    const res = await fourthwallGet<FourthwallCart>(`${API_URL}/carts/${cartId}`, {
      currency
    }, {
      cache: 'no-store'
    });

    return reshapeCart(res.body);
  } catch (e) {
    console.error('CART ERROR', e);
    return undefined;
  }
}

export async function createCart(): Promise<Cart> {
  try {
    const res = await fourthwallPost<FourthwallCart>(`${API_URL}/carts`, {
      items: []
    });

    return reshapeCart(res.body);
  } catch (e) {
    console.error('CART CREATE ERROR', e);
    throw e;
  }
}

export async function addToCart(
  cartId: string,
  lines: { merchandiseId: string; quantity: number }[]
): Promise<Cart> {

  const items = lines.map((line) => ({
    variantId: line.merchandiseId,
    quantity: line.quantity
  }));

  const res = await fourthwallPost<FourthwallCart>(`${API_URL}/carts/${cartId}/add`, {
    items,
  }, {
    cache: 'no-store'    
  });

  return reshapeCart(res.body);
}

export async function removeFromCart(
  cartId: string,
  lines: { id: string; quantity: number }[]
): Promise<Cart> {
  const items = lines.map((line) => ({
    variantId: line.id,
    quantity: line.quantity
  }));

  const res = await fourthwallPost<FourthwallCart>(`${API_URL}/carts/${cartId}/remove`, {
    items,
  }, {
    cache: 'no-store'
  });

  return reshapeCart(res.body);
}

export async function updateCart(
  cartId: string,
  lines: { id: string; merchandiseId: string; quantity: number }[]
): Promise<Cart> {
  const items = lines.map((line) => ({
    variantId: line.merchandiseId,
    quantity: line.quantity
  }));

  const res = await fourthwallPost<FourthwallCart>(`${API_URL}/carts/${cartId}/change`, {
    items,
  }, {
    cache: 'no-store'
  });

  return reshapeCart(res.body);
}

/**
 * Shop operations
 */
export async function getShop(): Promise<FourthwallShop> {
  const res = await fourthwallGet<FourthwallShop>(
    `${API_URL}/shop`,
    {},
    { next: { revalidate: 3600 } }
  );

  return res.body;
}

export async function getCheckoutUrl(): Promise<string> {
  const shop = await getShop();

  if (shop.publicDomain) {
    return `https://${shop.publicDomain}`;
  }

  return `https://${shop.domain}.fourthwall.com`;
}

/**
 * Static pages
 */
export type StaticPage = {
  handle: string;
  title: string;
  description: string;
  bodyHtml: string;
};

export async function getStaticPage(handle: string): Promise<StaticPage | null> {
  try {
    const checkoutUrl = await getCheckoutUrl();
    const res = await fetch(`${checkoutUrl}/platform/api/v1/pages/${handle}.json`, {
      next: { revalidate: 3600 }
    });

    if (!res.ok) {
      return null;
    }

    return res.json();
  } catch {
    return null;
  }
}

/**
 * OG Image operations
 */
export async function getShopOgImage(): Promise<string | null> {
  try {
    const checkoutUrl = await getCheckoutUrl();
    const res = await fetch(`${checkoutUrl}/platform/api/v1/og-image`, {
      next: { revalidate: 3600 }
    });

    if (!res.ok) return null;

    const data: FourthwallOgImageResponse = await res.json();
    return data.url;
  } catch {
    return null;
  }
}

/**
 * Analytics configuration
 */
type AnalyticsProvider = {
  provider_name: string;
  settings: Record<string, string | null>;
};

type AnalyticsResponse = {
  providers: AnalyticsProvider[];
};

export async function getAnalyticsConfig(): Promise<{
  ga4Id: string;
  fbPixelId: string;
  tiktokId: string;
  klaviyoId: string;
  useServerAnalytics: boolean;
}> {
  const fallback = {
    ga4Id: '',
    fbPixelId: '',
    tiktokId: '',
    klaviyoId: '',
    useServerAnalytics: false
  };

  try {
    const checkoutUrl = await getCheckoutUrl();
    const res = await fetch(`${checkoutUrl}/platform/analytics.json`, {
      next: { revalidate: 3600 }
    });

    if (!res.ok) {
      return fallback;
    }

    const data: AnalyticsResponse = await res.json();

    const getProvider = (name: string) =>
      data.providers?.find(p => p.provider_name === name);

    const fbCapi = getProvider('facebook_capi');

    return {
      ga4Id: getProvider('ga4')?.settings?.id || fallback.ga4Id,
      fbPixelId: fbCapi?.settings?.pixelId || getProvider('facebook')?.settings?.pixelId || fallback.fbPixelId,
      tiktokId: getProvider('tiktok')?.settings?.id || fallback.tiktokId,
      klaviyoId: getProvider('klaviyo')?.settings?.publicApiKey || fallback.klaviyoId,
      useServerAnalytics: fbCapi?.settings?.pixelId ? true : fallback.useServerAnalytics
    };
  } catch {
    return fallback;
  }
}
