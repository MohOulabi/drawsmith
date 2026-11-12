# Diagrams in a docs page

Every diagram on this page was drawn when the page was built. The page loads
no script for them: their colours come from the site's theme stylesheet, so
the switch above changes them with the rest of the page.

## A flowchart with a title

```mermaid title="Checkout flow"
flowchart LR
  cart[Cart] --> pay{Pay now?}
  pay -- yes --> card[Card payment]
  pay -- later --> invoice[Send invoice]
  card --> done([Order placed])
  invoice --> done
```

## A sequence diagram

```mermaid
sequenceDiagram
  participant Reader
  participant Site
  participant CDN
  Reader->>Site: Open the page
  Site->>CDN: Fetch the HTML
  CDN-->>Site: Page with diagrams inline
  Site-->>Reader: Drawn at once
```

## A Drawsmith document

```drawsmith title="Build pipeline"
{
  "version": 1,
  "direction": "LR",
  "nodes": [
    { "id": "md", "label": "Markdown" },
    { "id": "plugin", "label": "rehypeDrawsmith" },
    { "id": "html", "label": "Static HTML" }
  ],
  "edges": [
    { "id": "a", "from": "md", "to": "plugin" },
    { "id": "b", "from": "plugin", "to": "html", "label": "inline SVG" }
  ]
}
```

## A type that is not drawn yet

```mermaid
gantt
  title Release plan
  section Build
  Plugin :a1, 2026-11-01, 5d
```

## Source shown on purpose

```mermaid nodraw
flowchart TD
  A --> B
```
