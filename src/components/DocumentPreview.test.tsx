import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DocumentPreview } from "./DocumentPreview";

describe("DocumentPreview compliance notice", () => {
  it.each(["estimate", "invoice", "contract"] as const)(
    "shows jurisdiction review guidance on %s documents",
    (type) => {
      render(<DocumentPreview branding={null} type={type} body={type === "contract" ? "Test agreement" : undefined} />);

      expect(screen.getByText(/Important state and local law notice/i)).toBeInTheDocument();
      expect(screen.getByText(/not legal advice/i)).toBeInTheDocument();
    },
  );
});

it("uses the company logo and secondary color on branded estimates", () => {
  render(<DocumentPreview type="estimate" branding={{
    id:"bfc",name:"Branden Fletcher Concrete",legal_name:null,logo_url:"bfc/logo.png",logo_signed_url:"/bfc-logo.png",
    brand_color:"#33EB06",brand_color_secondary:"#101510",address:null,phone:null,email:null,website:null,tax_id:null,document_defaults:{}
  }} lineItems={[{description:"Concrete",quantity:1,unit_price:100,total:100}]} subtotal={100} total={100} />);
  expect(screen.getByAltText("Branden Fletcher Concrete")).toHaveAttribute("src", "/bfc-logo.png");
  expect(screen.getByText("Description").closest("tr")).toHaveStyle({backgroundColor:"rgb(16, 21, 16)",color:"rgb(255, 255, 255)"});
});
