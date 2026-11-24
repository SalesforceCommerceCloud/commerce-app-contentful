# Included Contentful models and starter mappings

[Mapping guide](model-mappings.md) · [Quick start](../README.md)

The CAP supplies the About Us page, content card and two-column grid renderers,
plus homepage composition and commerce-section adapters.
Their namespaced models provide a reproducible example of mapping fields, linked
images and nested regions to registered React components. Your own models and
components do not need these field names; use the [mapping guide](model-mappings.md)
for their contracts.

## Demo models

See [Contentful storefront demonstrations](contentful-demos.md) for the model/renderer
reference, shared provisioning steps and demo behavior. Installing the CAP does not
create Contentful resources. The seed scripts are the executable schema/content
reference. For a smaller Page Designer example, select a provisioned About Us card
with **Contentful Content** rather than the whole page entry.

## Starter mappings

The following is the complete starter JSON shipped in
`package/storefront-next/src/extensions/contentful/config/model-mappings.json`.
Edit the copied file in your storefront,
[register the mapping Vite plugin](configuration.md#register-mapping-validation),
then rebuild and deploy. The registered plugin validates structure and renderer registration on each fresh
development startup and build; restart development after edits. This is
explicit configuration, with no fallback defaults; `{}` disables all models.

```json
{
  "sfnextDemoAboutUs": {
    "renderer": "Contentful.aboutUsPage",
    "fields": {
      "title": "title",
      "homeLabel": "homeLabel",
      "breadcrumbLabel": "breadcrumbLabel",
      "metaDescription": "metaDescription",
      "socialImageUrl": "socialImage.fields.file.url"
    },
    "regions": {
      "headline": "headline",
      "additionalinformation": "additionalinformation"
    }
  },
  "sfnextDemoAboutUsCard": {
    "renderer": "Contentful.aboutUsCard",
    "fields": {
      "title": "title",
      "description": "description",
      "imageUrl": "image.fields.file.url",
      "imageAlt": "imageAlt",
      "buttonText": "buttonText",
      "buttonLink": "buttonLink",
      "variant": "variant"
    }
  },
  "sfnextDemoAboutUsGrid": {
    "renderer": "Contentful.aboutUsGrid",
    "fields": {
      "internalName": "internalName"
    },
    "regions": {
      "left": "left",
      "right": "right"
    }
  },
  "sfnextDemoHome": {
    "renderer": "Contentful.homePage",
    "fields": {
      "title": "title",
      "metaDescription": "metaDescription",
      "socialImageUrl": "socialImage.fields.file.url"
    },
    "regions": {
      "sections": "sections"
    }
  },
  "sfnextDemoHomeHeroCarousel": {
    "renderer": "Contentful.homeHeroCarousel",
    "fields": {
      "internalName": "internalName",
      "autoPlay": "autoPlay",
      "autoPlayInterval": "autoPlayInterval",
      "showNavigation": "showNavigation",
      "showDots": "showDots"
    },
    "regions": {
      "slides": "slides"
    }
  },
  "sfnextDemoHomeHeroSlide": {
    "renderer": "Contentful.homeHeroSlide",
    "fields": {
      "title": "title",
      "subtitle": "subtitle",
      "imageAlt": "imageAlt",
      "ctaText": "ctaText",
      "ctaLink": "ctaLink",
      "ctaAriaLabel": "ctaAriaLabel",
      "overlayPosition": "overlayPosition",
      "overlayAlignment": "overlayAlignment",
      "imageUrl": "image.fields.file"
    }
  },
  "sfnextDemoHomeProducts": {
    "renderer": "Contentful.homeProducts",
    "fields": {
      "title": "title",
      "categoryId": "categoryId",
      "limit": "limit",
      "shopAllUrl": "shopAllUrl",
      "shopAllText": "shopAllText",
      "failureMessage": "failureMessage"
    }
  },
  "sfnextDemoHomeCategories": {
    "renderer": "Contentful.homeCategories",
    "fields": {
      "title": "title",
      "subtitle": "subtitle",
      "parentId": "parentId",
      "failureMessage": "failureMessage"
    }
  },
  "sfnextDemoHomeCardGrid": {
    "renderer": "Contentful.homeCardGrid",
    "fields": {
      "internalName": "internalName"
    },
    "regions": {
      "cards": "cards"
    }
  },
  "sfnextDemoHomeCard": {
    "renderer": "Contentful.homeCard",
    "fields": {
      "title": "title",
      "description": "description",
      "imageAlt": "imageAlt",
      "buttonText": "buttonText",
      "buttonLink": "buttonLink",
      "buttonAriaLabel": "buttonAriaLabel",
      "imageUrl": "image.fields.file.url"
    }
  },
  "sfnextDemoHomeText": {
    "renderer": "Contentful.homeText",
    "fields": {
      "heading": "heading",
      "body": "body"
    }
  }
}
```

The `sfnextDemoAboutUs*` and `sfnextDemoHome*` mappings support the
[demonstrations](contentful-demos.md). Preserve your own mappings when copying this file.
