import { Link } from "react-router";

interface ProductItem {
  id: number;
  product_id?: string;
  asin?: string;
  title: string;
  image_url: string;
  category: string | null;
  price?: string | null;
  original_price?: string | null;
  rating?: number | null;
  marketplace?: string | null;
}

type ProductCardVariant = "default" | "homepageCompact";

interface ProductCardProps {
  item: ProductItem;
  href?: string;
  primaryHref?: string;
  variant?: ProductCardVariant;
  badgeLabel?: string;
  description?: string;
  primaryCtaLabel?: string;
  secondaryCtaLabel?: string;
}

export function ProductCard({
  item,
  href,
  primaryHref,
  variant = "default",
  badgeLabel,
  description,
  primaryCtaLabel = "Open product page",
  secondaryCtaLabel,
}: ProductCardProps) {
  const url = href || (item.asin ? `/deals/${item.asin}` : `/deals`);
  const primaryUrl = primaryHref || url;

  if (variant === "homepageCompact") {
    // Generated retail URLs are external documents, not router destinations.
    // Restrict the fast path to the exact supported affiliate URL shape.
    const externalAmazon = /^https:\/\/www\.amazon\.(?:com|ca|co\.uk|de|it|fr|es)\/dp\/[A-Z0-9]{10}\?tag=[a-z0-9][a-z0-9_-]{1,79}$/i.test(primaryUrl);
    const ctaClassName = "pc-compact-cta hover:bg-primary-hover";
    const ctaContent = <><span className="sm:hidden">{primaryHref ? "Amazon" : "Details"}</span><span className="hidden sm:inline">{primaryCtaLabel}</span></>;
    return (
      <article className="group pc-compact-outer hover:-translate-y-0.5 hover:shadow-[0_20px_60px_-30px_rgba(11,128,128,0.35)]">
        <div className="pc-compact-head">
          <span className="pc-compact-market">
            {item.marketplace || "US"}
          </span>
          <span className="pc-compact-badge">
            {badgeLabel || "Amazon"}
          </span>
        </div>

        <Link to={url} className="block">
          <div className="pc-compact-frame">
            <img
              src={item.image_url}
              alt={item.title}
              className="pc-compact-image group-hover:scale-105"
              loading="lazy"
            />
          </div>
        </Link>

        <span className="pc-compact-category">
          {item.category || "General"}
        </span>

        <h3 className="pc-compact-title">
          {item.title}
        </h3>

        {description ? (
          <p className="pc-compact-description">{description}</p>
        ) : null}

        <div className="pc-compact-actions">
          {externalAmazon
            ? <a href={primaryUrl} className={ctaClassName}>{ctaContent}</a>
            : <Link to={primaryUrl} className={ctaClassName}>{ctaContent}</Link>}
          {secondaryCtaLabel ? (
            <Link
              to={url}
              className="pc-compact-secondary hover:text-primary"
            >
              {secondaryCtaLabel}
            </Link>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <Link
      to={url}
      className="group pc-standard-outer hover:-translate-y-0.5 hover:shadow-[0_20px_60px_-30px_rgba(11,128,128,0.35)]"
    >
      <div className="pc-standard-head">
        <span className="pc-standard-market">
          {item.marketplace || "US"}
        </span>
        <span className="pc-standard-badge">
          Amazon
        </span>
      </div>

      <div className="pc-standard-frame">
        <img 
          src={item.image_url} 
          alt={item.title} 
          className="pc-standard-image group-hover:scale-105"
          loading="lazy"
        />
      </div>

      <div className="pc-standard-copy">
        <span className="pc-standard-category">
          {item.category || "General"}
        </span>

        <h3 className="pc-standard-title group-hover:text-primary">
          {item.title}
        </h3>

        <div className="pc-standard-actions">
          <span className="pc-standard-cta group-hover:underline">
            {primaryCtaLabel} →
          </span>
        </div>
      </div>
    </Link>
  );
}
