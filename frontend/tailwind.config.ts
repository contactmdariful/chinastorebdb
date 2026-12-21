import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}", "./.lovable/staging/courier-finance/ui/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        // Same 1280 px as the home page sections had (max-w-7xl), so the site uses one width.
        "2xl": "1280px",
      },
    },
    extend: {
      // Readable type scale (Bangla needs more room than Latin at the same size):
      // xs 12→13 px, sm 14→15 px, base keeps 16 px with taller line-height.
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.25rem' }],
        sm: ['0.9375rem', { lineHeight: '1.4rem' }],
        base: ['1rem', { lineHeight: '1.65rem' }],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        'gallery-discount': "hsl(var(--gallery-discount))",
        'gallery-shipping': "hsl(var(--gallery-shipping))",
        'gallery-badge-foreground': "hsl(var(--gallery-badge-foreground))",
        'gallery-limited': "hsl(var(--gallery-limited))",
        offer: {
          DEFAULT: "hsl(var(--offer))",
          foreground: "hsl(var(--offer-foreground))",
        },
        delivery: {
          DEFAULT: "hsl(var(--delivery))",
          surface: "hsl(var(--delivery-surface))",
        },
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        "card-rest": "0 1px 3px 0 hsl(230 40% 14% / 0.04), 0 1px 2px -1px hsl(230 40% 14% / 0.04)",
        "card-hover": "0 20px 40px -12px hsl(24 85% 50% / 0.15), 0 8px 20px -8px hsl(230 40% 14% / 0.08)",
        "glow": "0 0 20px -4px hsl(24 85% 50% / 0.25)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.6s ease-out both",
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    // Scoped class so the existing inert `prose` classes (CMS pages, legacy
    // descriptions) keep their current look; only rich descriptions use it.
    require("@tailwindcss/typography")({ className: "rd-prose" }),
  ],
} satisfies Config;
