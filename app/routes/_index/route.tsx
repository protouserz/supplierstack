import type { ReactNode } from "react";
import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { redirect, useLoaderData } from "react-router";

import { login } from "../../shopify.server";
import { useI18n } from "../../i18n/I18nProvider";
import {
  LOCALE_NAMES,
  SUPPORTED_LOCALES,
  messagesFor,
  type AppLocale,
} from "../../i18n/index";
import type { MessageKey } from "../../i18n/en";

import styles from "./styles.module.css";

export const links = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Noto+Sans+Arabic:wght@400;600;700&family=Noto+Sans+Hebrew:wght@400;600;700&display=swap",
  },
];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export const meta: MetaFunction = ({ matches }) => {
  const rootMatch = matches.find((match) => match?.id === "root");
  const locale =
    ((rootMatch?.data as { locale?: AppLocale } | undefined)?.locale as AppLocale) ||
    "en";
  const messages = messagesFor(locale);
  return [
    { title: messages["meta.title"] },
    { name: "description", content: messages["meta.description"] },
    { property: "og:title", content: messages["meta.title"] },
    { property: "og:description", content: messages["meta.description"] },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
};

type IconName =
  | "check"
  | "lock"
  | "arrow"
  | "sparkle"
  | "map"
  | "diff"
  | "shield"
  | "layers"
  | "archive"
  | "clock"
  | "refresh"
  | "sliders"
  | "tag"
  | "download"
  | "paw"
  | "medical"
  | "trophy"
  | "globe"
  | "store";

const ICON_PATHS: Record<IconName, ReactNode> = {
  check: <path d="m5 12 4.5 4.5L19 7" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />,
  map: (
    <>
      <path d="M4 6h16M4 12h9M4 18h6" />
      <circle cx="17" cy="15" r="3.2" />
      <path d="m19.4 17.5 2 2" />
    </>
  ),
  diff: (
    <>
      <path d="M8 4v16M16 4v16M4 9h8M12 15h8" />
      <circle cx="8" cy="9" r="1.4" fill="currentColor" />
      <circle cx="16" cy="15" r="1.4" fill="currentColor" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 3v5c0 4.4-2.8 7.7-7 9-4.2-1.3-7-4.6-7-9V6l7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v11h14V8M9 12h6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v5h-5" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
  tag: (
    <>
      <path d="M3 12V4h8l10 10-8 8L3 12Z" />
      <circle cx="7.5" cy="8.5" r="1.2" />
    </>
  ),
  download: <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
  paw: (
    <>
      <circle cx="7" cy="9" r="1.8" />
      <circle cx="12" cy="6.5" r="1.8" />
      <circle cx="17" cy="9" r="1.8" />
      <path d="M8 15c0-2.5 2-4 4-4s4 1.5 4 4c0 2.2-1.8 3.5-4 3.5S8 17.2 8 15Z" />
    </>
  ),
  medical: <path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5V4Z" />,
  trophy: (
    <>
      <path d="M8 4h8v4a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 12v4M8 20h8M10 16h4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
    </>
  ),
  store: (
    <>
      <path d="M4 10V20h16V10M3 10l2-6h14l2 6" />
      <path d="M9 20v-5h6v5" />
    </>
  ),
};

function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

const FEATURES: { title: MessageKey; body: MessageKey; icon: IconName }[] = [
  { title: "features.1.title", body: "features.1.body", icon: "map" },
  { title: "features.2.title", body: "features.2.body", icon: "diff" },
  { title: "features.3.title", body: "features.3.body", icon: "shield" },
  { title: "features.4.title", body: "features.4.body", icon: "layers" },
  { title: "features.5.title", body: "features.5.body", icon: "archive" },
  { title: "features.6.title", body: "features.6.body", icon: "clock" },
  { title: "features.7.title", body: "features.7.body", icon: "refresh" },
  { title: "features.8.title", body: "features.8.body", icon: "sliders" },
  { title: "features.9.title", body: "features.9.body", icon: "tag" },
  { title: "features.10.title", body: "features.10.body", icon: "download" },
];

const VERTICALS: {
  key: "pet" | "medical" | "sports";
  icon: IconName;
  attrs: MessageKey[];
  suppliers: string[];
}[] = [
  {
    key: "pet",
    icon: "paw",
    attrs: [
      "attr.size",
      "attr.flavor",
      "attr.species",
      "attr.life_stage",
      "attr.breed_size",
      "attr.food_form",
    ],
    suppliers: [
      "Phillips Pet Food & Supplies",
      "Animal Supply Company",
      "Pet Food Experts",
      "PetEdge",
      "Central Garden & Pet",
    ],
  },
  {
    key: "medical",
    icon: "medical",
    attrs: [
      "attr.size",
      "attr.pack_quantity",
      "attr.unit_of_measure",
      "attr.sterile",
      "attr.ndc",
      "attr.latex_free",
    ],
    suppliers: ["McKesson", "Cardinal Health", "Medline", "Henry Schein", "Owens & Minor"],
  },
  {
    key: "sports",
    icon: "trophy",
    attrs: [
      "attr.size",
      "attr.color",
      "attr.style",
      "attr.sport",
      "attr.skill_level",
      "attr.material",
      "attr.weight",
    ],
    suppliers: ["BSN Sports", "Augusta Sportswear", "Champro", "SanMar", "Franklin Sports"],
  },
];

const FORMATS = [
  "CSV",
  "TSV",
  "XLSX",
  "XML",
  "JSON",
  "JSON Lines",
  "X12 832",
  "X12 846",
  "X12 888",
  "EDIFACT PRICAT",
];

function ConnectForm({ showForm }: { showForm: boolean }) {
  const { t } = useI18n();
  if (!showForm) return null;
  return (
    <form className={styles.connectForm} method="post" action="/auth/login">
      <label className={styles.shopField}>
        <span className={styles.shopLabel}>{t("hero.shopLabel")}</span>
        <input
          className={styles.shopInput}
          type="text"
          name="shop"
          inputMode="url"
          autoComplete="url"
          placeholder={t("hero.shopPlaceholder")}
          required
        />
      </label>
      <button className={styles.primaryButton} type="submit">
        {t("hero.cta")}
        <Icon name="arrow" className={styles.buttonIcon} />
      </button>
      <p className={styles.shopHint}>
        <Icon name="lock" className={styles.hintIcon} />
        {t("hero.shopHint")}
      </p>
    </form>
  );
}

function Logo() {
  return (
    <span className={styles.logoMark} aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">
        <rect width="32" height="32" rx="9" fill="url(#ss-logo-gradient)" />
        <path d="M9 12.2 16 8l7 4.2-7 4.2-7-4.2Z" fill="#fff" />
        <path d="m9 16.3 7 4.2 7-4.2" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".75" />
        <path d="m9 20.2 7 4 7-4" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".45" />
        <defs>
          <linearGradient id="ss-logo-gradient" x1="0" y1="0" x2="32" y2="32">
            <stop stopColor="#6366f1" />
            <stop offset="1" stopColor="#0ea5e9" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}

function LanguageSwitcher() {
  const { locale, t } = useI18n();
  return (
    <details className={styles.lang}>
      <summary className={styles.langButton} aria-label={t("common.language")}>
        <Icon name="globe" className={styles.langIcon} />
        <span className={styles.langCurrent}>{LOCALE_NAMES[locale]}</span>
      </summary>
      <div className={styles.langMenu} role="menu">
        {SUPPORTED_LOCALES.map((code) => (
          <a
            key={code}
            href={`?locale=${encodeURIComponent(code)}`}
            hrefLang={code}
            className={`${styles.langOption} ${code === locale ? styles.langOptionActive : ""}`}
          >
            {LOCALE_NAMES[code]}
          </a>
        ))}
      </div>
    </details>
  );
}

export default function Landing() {
  const { showForm } = useLoaderData<typeof loader>();
  const { t } = useI18n();
  const year = new Date().getFullYear();

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a className={styles.brand} href="/">
            <Logo />
            <span className={styles.brandText}>SupplierStack</span>
          </a>
          <nav className={styles.nav} aria-label="Primary">
            <a href="#features">{t("nav.features")}</a>
            <a href="#industries">{t("nav.industries")}</a>
            <a href="#formats">{t("nav.formats")}</a>
            <a href="#how">{t("nav.how")}</a>
            <a href="#faq">{t("nav.faq")}</a>
          </nav>
          <div className={styles.headerActions}>
            <LanguageSwitcher />
            <a href="#connect" className={styles.loginLink}>
              {t("nav.signIn")}
            </a>
          </div>
        </div>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={styles.heroGlowA} aria-hidden="true" />
          <div className={styles.heroGlowB} aria-hidden="true" />
          <div className={styles.heroGrid} aria-hidden="true" />
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <span className={styles.eyebrow}>
                <Icon name="sparkle" className={styles.eyebrowIcon} />
                {t("hero.badge")}
              </span>
              <h1 className={styles.heroTitle}>{t("hero.title")}</h1>
              <p className={styles.heroSubtitle}>{t("hero.subtitle")}</p>
              <div id="connect">
                <ConnectForm showForm={showForm} />
              </div>
              <ul className={styles.trustList}>
                <li>
                  <Icon name="check" className={styles.trustIcon} />
                  {t("hero.trust1")}
                </li>
                <li>
                  <Icon name="check" className={styles.trustIcon} />
                  {t("hero.trust2")}
                </li>
                <li>
                  <Icon name="check" className={styles.trustIcon} />
                  {t("hero.trust3")}
                </li>
              </ul>
            </div>

            <div className={styles.heroVisual} aria-hidden="true">
              <div className={styles.previewCard}>
                <div className={styles.previewTop}>
                  <span className={styles.previewDots}>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className={styles.previewTitle}>{t("hero.previewTitle")}</span>
                  <span className={styles.previewBadge}>{t("formats.note").split(" · ")[0]}</span>
                </div>
                <div className={styles.previewStats}>
                  <span className={styles.statPillNew}>
                    + {t("hero.previewNew")}
                  </span>
                  <span className={styles.statPillUpdate}>
                    ~ {t("hero.previewUpdate")}
                  </span>
                  <span className={styles.statPillUnchanged}>
                    = {t("hero.previewUnchanged")}
                  </span>
                </div>
                <div className={styles.previewRows}>
                  <div className={styles.previewRow}>
                    <span className={styles.productThumbPet}>
                      <Icon name="paw" />
                    </span>
                    <span className={styles.productInfo}>
                      <strong>{t("hero.previewProduct1")}</strong>
                      <small>PET-2002 · $34.99</small>
                    </span>
                    <span className={styles.rowBadgeNew}>{t("hero.previewNew")}</span>
                  </div>
                  <div className={styles.previewRow}>
                    <span className={styles.productThumbMedical}>
                      <Icon name="medical" />
                    </span>
                    <span className={styles.productInfo}>
                      <strong>{t("hero.previewProduct2")}</strong>
                      <small>MED-1001 · $21.99</small>
                    </span>
                    <span className={styles.rowBadgeUpdate}>{t("hero.previewUpdate")}</span>
                  </div>
                  <div className={styles.previewRow}>
                    <span className={styles.productThumbSports}>
                      <Icon name="trophy" />
                    </span>
                    <span className={styles.productInfo}>
                      <strong>{t("hero.previewProduct3")}</strong>
                      <small>SPT-1001 · $42.99</small>
                    </span>
                    <span className={styles.rowBadgeUnchanged}>
                      {t("hero.previewUnchanged")}
                    </span>
                  </div>
                </div>
                <div className={styles.previewFlag}>
                  <Icon name="shield" className={styles.flagIcon} />
                  <span>{t("hero.previewFlag")}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.statsBand} aria-label="Product highlights">
          <div className={styles.statsInner}>
            <div className={styles.stat}>
              <strong>{t("stats.formats.value")}</strong>
              <span>{t("stats.formats.label")}</span>
            </div>
            <div className={styles.stat}>
              <strong>{t("stats.presets.value")}</strong>
              <span>{t("stats.presets.label")}</span>
            </div>
            <div className={styles.stat}>
              <strong>{t("stats.languages.value")}</strong>
              <span>{t("stats.languages.label")}</span>
            </div>
          </div>
        </section>

        <section id="industries" className={styles.section}>
          <div className={styles.sectionInner}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionKicker}>{t("nav.industries")}</span>
              <h2 className={styles.sectionTitle}>{t("verticals.title")}</h2>
              <p className={styles.sectionSubtitle}>{t("verticals.subtitle")}</p>
            </div>
            <div className={styles.verticalGrid}>
              {VERTICALS.map((vertical) => (
                <article
                  key={vertical.key}
                  className={`${styles.verticalCard} ${styles[`vertical_${vertical.key}`]}`}
                >
                  <div className={styles.verticalHead}>
                    <span className={styles.verticalIcon}>
                      <Icon name={vertical.icon} />
                    </span>
                    <div>
                      <h3>{t(`vertical.${vertical.key}.label`)}</h3>
                      <p className={styles.verticalTagline}>
                        {t(`vertical.${vertical.key}.tagline`)}
                      </p>
                    </div>
                  </div>
                  <p className={styles.verticalDesc}>
                    {t(`vertical.${vertical.key}.desc`)}
                  </p>
                  <div className={styles.verticalBlock}>
                    <span className={styles.verticalLabel}>{t("verticals.attributes")}</span>
                    <div className={styles.chipRow}>
                      {vertical.attrs.map((attr) => (
                        <span key={attr} className={styles.chip}>
                          {t(attr)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className={styles.verticalBlock}>
                    <span className={styles.verticalLabel}>{t("verticals.suppliers")}</span>
                    <p className={styles.supplierList}>{vertical.suppliers.join(" · ")}</p>
                  </div>
                  <a
                    className={styles.templateLink}
                    href={`/templates/${vertical.key}`}
                  >
                    <Icon name="download" className={styles.templateIcon} />
                    {t("verticals.template")}
                  </a>
                </article>
              ))}
            </div>
            <p className={styles.verticalNote}>{t("verticals.note")}</p>
          </div>
        </section>

        <section id="features" className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.sectionInner}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionKicker}>{t("nav.features")}</span>
              <h2 className={styles.sectionTitle}>{t("features.title")}</h2>
              <p className={styles.sectionSubtitle}>{t("features.subtitle")}</p>
            </div>
            <div className={styles.featureGrid}>
              {FEATURES.map((feature, index) => (
                <article key={feature.title} className={styles.featureCard}>
                  <span className={styles.featureIcon}>
                    <Icon name={feature.icon} />
                  </span>
                  <span className={styles.featureNumber}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3>{t(feature.title)}</h3>
                  <p>{t(feature.body)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="formats" className={styles.formatSection}>
          <div className={styles.sectionInner}>
            <div className={styles.formatLayout}>
              <div>
                <span className={styles.sectionKickerLight}>{t("nav.formats")}</span>
                <h2 className={styles.formatTitle}>{t("formats.title")}</h2>
                <p className={styles.formatSubtitle}>{t("formats.subtitle")}</p>
              </div>
              <div className={styles.formatPanel}>
                <div className={styles.formatFlow}>
                  <span className={styles.flowNode}>
                    <Icon name="download" />
                  </span>
                  <span className={styles.flowArrow}>
                    <Icon name="arrow" />
                  </span>
                  <span className={styles.flowNodeAccent}>
                    <Icon name="sparkle" />
                  </span>
                  <span className={styles.flowArrow}>
                    <Icon name="arrow" />
                  </span>
                  <span className={styles.flowNode}>
                    <Icon name="store" />
                  </span>
                </div>
                <div className={styles.formatChips}>
                  {FORMATS.map((format) => (
                    <span key={format} className={styles.formatChip}>
                      {format}
                    </span>
                  ))}
                </div>
                <p className={styles.formatNote}>{t("formats.note")}</p>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className={styles.section}>
          <div className={styles.sectionInner}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionKicker}>{t("nav.how")}</span>
              <h2 className={styles.sectionTitle}>{t("how.title")}</h2>
              <p className={styles.sectionSubtitle}>{t("how.subtitle")}</p>
            </div>
            <div className={styles.stepsGrid}>
              {(
                [
                  ["how.1.title", "how.1.body"],
                  ["how.2.title", "how.2.body"],
                  ["how.3.title", "how.3.body"],
                ] as [MessageKey, MessageKey][]
              ).map(([title, body], index) => (
                <article key={title} className={styles.stepCard}>
                  <span className={styles.stepNumber}>{index + 1}</span>
                  <h3>{t(title)}</h3>
                  <p>{t(body)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.sectionInner}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionKicker}>{t("nav.faq")}</span>
              <h2 className={styles.sectionTitle}>{t("faq.title")}</h2>
            </div>
            <div className={styles.faqList}>
              {[1, 2, 3, 4, 5, 6].map((index) => (
                <details key={index} className={styles.faqItem}>
                  <summary>
                    <span>{t(`faq.${index}.q` as MessageKey)}</span>
                    <span className={styles.faqPlus} aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p>{t(`faq.${index}.a` as MessageKey)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.ctaSection}>
          <div className={styles.ctaInner}>
            <div>
              <h2>{t("cta.title")}</h2>
              <p>{t("cta.subtitle")}</p>
            </div>
            <div className={styles.ctaActions}>
              <a href="#connect" className={styles.ctaButton}>
                {t("cta.button")}
                <Icon name="arrow" className={styles.buttonIcon} />
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <a className={styles.brand} href="/">
              <Logo />
              <span className={styles.brandTextLight}>SupplierStack</span>
            </a>
            <p>{t("footer.tagline")}</p>
          </div>
          <div className={styles.footerLinks}>
            <a href="/privacy">{t("footer.privacy")}</a>
            <a href="/support">{t("footer.support")}</a>
          </div>
          <p className={styles.footerCopy}>{t("footer.rights", { year })}</p>
        </div>
      </footer>
    </div>
  );
}
