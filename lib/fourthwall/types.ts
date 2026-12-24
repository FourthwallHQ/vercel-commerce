export type FourthwallMoney = {
  value: number;
  currency: string;
}

export type FourthwallCollection = {
  id: string;
  name: string;
  slug: string;
  description: string;
  updatedAt: string;
};

export type FourthwallProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;

  images: FourthwallProductImage[];
  variants?: FourthwallProductVariant[]; // Bundles don't have `variants`

  updatedAt: string;
};

export type FourthwallProductImage = {
  id: string;
  url: string;
  transformedUrl: string;
  width: number;
  height: number;
};

export type FourthwallProductVariant = {
  id: string;
  name: string;
  sku: string;
  unitPrice: FourthwallMoney;

  images: FourthwallProductImage[];

  stock: {
    type: 'UNLIMITED' | 'LIMITED';
    inStock?: number;
  }

  // other attr
  attributes: {
    description: string;
    color?: {
      name: string;
      swatch: string;
    },
    size?: {
      name: string;
    };
  }

  product?: {
    id: string;
    slug: string;
    name: string;
  }
};

export type FourthwallCart = {
  id: string | undefined;
  items: FourthwallCartItem[];
};

export type FourthwallCartItem = {
  variant: FourthwallProductVariant;
  quantity: number;
};

export type FourthwallCheckout = {
  id: string
};

export type FourthwallShop = {
  id: string;
  name: string;
  domain: string;
  publicDomain: string;
};

export type FourthwallOgImageResponse = {
  url: string | null;
};
