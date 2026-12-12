// Three diagrams to try the page with, one in each format it opens.
// [!mark samples:3]
export const SAMPLES = [
  {
    name: 'Mermaid',
    text: `flowchart LR
  cart[Cart] --> pay{Pay now?}
  pay -->|Card| charge[Take the payment]
  pay -->|Later| invoice[Send an invoice]
  charge ---> pack([Pack the order])
  invoice --> pack
  click charge callback "Opens the payment"
`,
  },
  {
    name: 'PlantUML',
    text: `@startuml
autonumber
actor Customer
participant "Web shop" as Shop
database Accounts
Customer -> Shop : Sign in
Shop -> Accounts : Check the password
Accounts --> Shop : Signed in
Shop --> Customer : Welcome back
@enduml
`,
  },
  {
    name: 'draw.io',
    text: `<mxfile host="drawio">
  <diagram id="order" name="Order">
    <mxGraphModel>
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
        <mxCell id="cart" value="Cart" style="rounded=1;arcSize=50;whiteSpace=wrap;" vertex="1" parent="1">
          <mxGeometry x="40" y="96" width="120" height="48" as="geometry" />
        </mxCell>
        <mxCell id="pay" value="Pay now?" style="rhombus;whiteSpace=wrap;fillColor=#fff2cc;strokeColor=#d6b656;" vertex="1" parent="1">
          <mxGeometry x="220" y="80" width="130" height="80" as="geometry" />
        </mxCell>
        <mxCell id="pack" value="Pack the order" style="rounded=1;whiteSpace=wrap;fillColor=#d5e8d4;strokeColor=#82b366;gradientColor=#ffffff;glass=1;" vertex="1" parent="1">
          <mxGeometry x="420" y="92" width="140" height="56" as="geometry" />
        </mxCell>
        <mxCell id="e1" style="edgeStyle=orthogonalEdgeStyle;" edge="1" parent="1" source="cart" target="pay">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e2" value="Paid" style="edgeStyle=orthogonalEdgeStyle;" edge="1" parent="1" source="pay" target="pack">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
`,
  },
];
