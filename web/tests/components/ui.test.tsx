import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, test, expect, vi } from "vitest";
import { Button } from "../../src/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "../../src/components/ui/card";
import { Dialog } from "../../src/components/ui/dialog";
import { Input } from "../../src/components/ui/input";
import { Label } from "../../src/components/ui/label";
import { Table, Thead, Tbody, Tr, Th, Td } from "../../src/components/ui/table";

// ─── Button ────────────────────────────────────────────────────────────────

describe("Button", () => {
  test("renders children text", () => {
    render(<Button>Click me</Button>);
    expect(screen.getByRole("button", { name: "Click me" })).toBeInTheDocument();
  });

  test("default variant applies bg-gray-900 and text-white classes", () => {
    render(<Button variant="default">Default</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("bg-gray-900");
    expect(btn).toHaveClass("text-white");
  });

  test("outline variant applies border and bg-white classes", () => {
    render(<Button variant="outline">Outline</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("border");
    expect(btn).toHaveClass("bg-white");
  });

  test("ghost variant does not apply bg-gray-900", () => {
    render(<Button variant="ghost">Ghost</Button>);
    const btn = screen.getByRole("button");
    expect(btn).not.toHaveClass("bg-gray-900");
  });

  test("destructive variant applies bg-red-600 and text-white", () => {
    render(<Button variant="destructive">Delete</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("bg-red-600");
    expect(btn).toHaveClass("text-white");
  });

  test("default size applies h-9 and px-4", () => {
    render(<Button size="default">Normal</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("h-9");
    expect(btn).toHaveClass("px-4");
  });

  test("sm size applies h-8 and px-3", () => {
    render(<Button size="sm">Small</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("h-8");
    expect(btn).toHaveClass("px-3");
  });

  test("lg size applies h-10 and px-6", () => {
    render(<Button size="lg">Large</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("h-10");
    expect(btn).toHaveClass("px-6");
  });

  test("disabled button has the disabled attribute set", () => {
    render(<Button disabled>Disabled</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  test("onClick fires when not disabled", async () => {
    const handler = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={handler}>Fire</Button>);
    await user.click(screen.getByRole("button"));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  test("onClick does not fire when disabled", async () => {
    const handler = vi.fn();
    const user = userEvent.setup();
    render(<Button disabled onClick={handler}>Disabled</Button>);
    await user.click(screen.getByRole("button"), { skipPointerEventsCheck: true } as Parameters<typeof user.click>[1]);
    expect(handler).not.toHaveBeenCalled();
  });

  test("extra className is appended", () => {
    render(<Button className="extra-class">Styled</Button>);
    expect(screen.getByRole("button")).toHaveClass("extra-class");
  });
});

// ─── Card ──────────────────────────────────────────────────────────────────

describe("Card", () => {
  test("Card renders as a div with rounded-lg and shadow-sm classes", () => {
    const { container } = render(<Card>Content</Card>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass("rounded-lg");
    expect(div).toHaveClass("shadow-sm");
  });

  test("Card renders children text content", () => {
    render(<Card>Hello Card</Card>);
    expect(screen.getByText("Hello Card")).toBeInTheDocument();
  });

  test("CardHeader renders with px-6 pt-6 padding", () => {
    const { container } = render(<CardHeader>Header</CardHeader>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass("px-6");
    expect(div).toHaveClass("pt-6");
  });

  test("CardTitle renders as h3 with font-semibold", () => {
    render(<CardTitle>My Title</CardTitle>);
    const h3 = screen.getByRole("heading", { level: 3 });
    expect(h3).toHaveTextContent("My Title");
    expect(h3).toHaveClass("font-semibold");
  });

  test("CardContent renders with px-6 pb-6 pt-4 padding", () => {
    const { container } = render(<CardContent>Body text</CardContent>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass("px-6");
    expect(div).toHaveClass("pb-6");
    expect(div).toHaveClass("pt-4");
  });

  test("Card sub-components compose correctly", () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Card Title</CardTitle>
        </CardHeader>
        <CardContent>Card body</CardContent>
      </Card>,
    );
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Card Title");
    expect(screen.getByText("Card body")).toBeInTheDocument();
  });

  test("Card accepts additional className", () => {
    const { container } = render(<Card className="custom-card">x</Card>);
    expect(container.firstChild).toHaveClass("custom-card");
    expect(container.firstChild).toHaveClass("rounded-lg"); // keeps base classes
  });
});

// ─── Dialog ────────────────────────────────────────────────────────────────

describe("Dialog", () => {
  test("renders nothing when open is false", () => {
    const { container } = render(<Dialog open={false} onClose={vi.fn()}>Hidden</Dialog>);
    expect(container).toBeEmptyDOMElement();
  });

  test("renders children when open is true", () => {
    render(<Dialog open={true} onClose={vi.fn()}>Dialog Content</Dialog>);
    expect(screen.getByText("Dialog Content")).toBeInTheDocument();
  });

  test("calls onClose when clicking the backdrop overlay", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const { container } = render(
      <Dialog open={true} onClose={onClose}>
        <span>Inner</span>
      </Dialog>,
    );
    // The backdrop is the outermost fixed div
    const backdrop = container.querySelector(".fixed.inset-0") as HTMLElement;
    await user.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("does not call onClose when clicking inside the dialog panel", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <Dialog open={true} onClose={onClose}>
        <button>Inner button</button>
      </Dialog>,
    );
    await user.click(screen.getByRole("button", { name: "Inner button" }));
    expect(onClose).not.toHaveBeenCalled();
  });

  test("dialog panel has max-w-md and rounded-lg classes", () => {
    const { container } = render(<Dialog open={true} onClose={vi.fn()}>Content</Dialog>);
    const panel = container.querySelector(".max-w-md") as HTMLElement;
    expect(panel).toHaveClass("rounded-lg");
    expect(panel).toHaveClass("bg-white");
  });

  test("open → close: content disappears after isOpen becomes false", () => {
    const { rerender } = render(<Dialog open={true} onClose={vi.fn()}>Visible</Dialog>);
    expect(screen.getByText("Visible")).toBeInTheDocument();
    rerender(<Dialog open={false} onClose={vi.fn()}>Visible</Dialog>);
    expect(screen.queryByText("Visible")).not.toBeInTheDocument();
  });

  test("accepts custom className on the dialog panel", () => {
    const { container } = render(
      <Dialog open={true} onClose={vi.fn()} className="custom-dialog">Content</Dialog>,
    );
    const panel = container.querySelector(".custom-dialog");
    expect(panel).toHaveClass("max-w-md");
  });
});

// ─── Input ────────────────────────────────────────────────────────────────

describe("Input", () => {
  test("renders an input element", () => {
    render(<Input placeholder="Type here" />);
    expect(screen.getByPlaceholderText("Type here")).toBeInTheDocument();
  });

  test("has base styling classes (h-9, rounded-md, border-gray-300)", () => {
    render(<Input data-testid="inp" />);
    const inp = screen.getByTestId("inp");
    expect(inp).toHaveClass("h-9");
    expect(inp).toHaveClass("rounded-md");
    expect(inp).toHaveClass("border-gray-300");
  });

  test("controlled value renders correctly", () => {
    render(<Input value="hello" onChange={vi.fn()} />);
    const inp = screen.getByDisplayValue("hello") as HTMLInputElement;
    expect(inp.value).toBe("hello");
  });

  test("onChange is called when user types", async () => {
    const handler = vi.fn();
    const user = userEvent.setup();
    render(<Input onChange={handler} />);
    const inp = screen.getByRole("textbox");
    await user.type(inp, "abc");
    expect(handler).toHaveBeenCalled();
  });

  test("disabled input prevents user interaction", () => {
    render(<Input disabled data-testid="inp" />);
    expect(screen.getByTestId("inp")).toBeDisabled();
  });

  test("accepts custom type (e.g. password)", () => {
    const { container } = render(<Input type="password" />);
    expect(container.querySelector("input")).toHaveAttribute("type", "password");
  });

  test("extra className is merged with base classes", () => {
    render(<Input className="extra-input" data-testid="inp" />);
    const inp = screen.getByTestId("inp");
    expect(inp).toHaveClass("extra-input");
    expect(inp).toHaveClass("h-9"); // base class preserved
  });
});

// ─── Label ────────────────────────────────────────────────────────────────

describe("Label", () => {
  test("renders label text", () => {
    render(<Label>Email address</Label>);
    expect(screen.getByText("Email address")).toBeInTheDocument();
  });

  test("has text-sm and font-medium classes", () => {
    const { container } = render(<Label>Name</Label>);
    const label = container.querySelector("label") as HTMLElement;
    expect(label).toHaveClass("text-sm");
    expect(label).toHaveClass("font-medium");
  });

  test("htmlFor associates label with input so clicking the label focuses it", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Label htmlFor="email-input">Email</Label>
        <input id="email-input" type="email" />
      </>,
    );
    const label = screen.getByText("Email");
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(label).toHaveAttribute("for", "email-input");
    expect(input).toHaveAttribute("id", "email-input");
    // The htmlFor↔id association means clicking the label moves focus to the input
    expect(input).not.toHaveFocus();
    await user.click(label);
    expect(input).toHaveFocus();
  });

  test("renders as a <label> element", () => {
    const { container } = render(<Label>Field</Label>);
    expect(container.querySelector("label")).toBeInTheDocument();
  });

  test("accepts custom className", () => {
    const { container } = render(<Label className="my-label">Field</Label>);
    expect(container.querySelector("label")).toHaveClass("my-label");
    expect(container.querySelector("label")).toHaveClass("text-sm");
  });
});

// ─── Table ────────────────────────────────────────────────────────────────

describe("Table", () => {
  test("Table renders a <table> element with w-full and text-sm", () => {
    const { container } = render(<Table />);
    const table = container.querySelector("table") as HTMLElement;
    expect(table).toHaveClass("w-full");
    expect(table).toHaveClass("text-sm");
  });

  test("Thead renders a <thead> with border-b and bg-gray-50", () => {
    const { container } = render(
      <Table>
        <Thead><Tr><Th>Name</Th></Tr></Thead>
      </Table>,
    );
    const thead = container.querySelector("thead") as HTMLElement;
    expect(thead).toHaveClass("border-b");
    expect(thead).toHaveClass("bg-gray-50");
  });

  test("Tbody renders a <tbody> element", () => {
    const { container } = render(
      <Table><Tbody><Tr><Td>Data</Td></Tr></Tbody></Table>,
    );
    expect(container.querySelector("tbody")).toBeInTheDocument();
  });

  test("Tr renders a <tr> with border-b and border-gray-100", () => {
    const { container } = render(
      <Table><Tbody><Tr><Td>x</Td></Tr></Tbody></Table>,
    );
    const tr = container.querySelector("tr") as HTMLElement;
    expect(tr).toHaveClass("border-b");
    expect(tr).toHaveClass("border-gray-100");
  });

  test("Th renders with font-medium and text-gray-600", () => {
    const { container } = render(
      <Table><Thead><Tr><Th>Header Cell</Th></Tr></Thead></Table>,
    );
    const th = container.querySelector("th") as HTMLElement;
    expect(th).toHaveClass("font-medium");
    expect(th).toHaveClass("text-gray-600");
    expect(th).toHaveTextContent("Header Cell");
  });

  test("Td renders with px-4 py-2 and text-gray-900", () => {
    const { container } = render(
      <Table><Tbody><Tr><Td>Cell Value</Td></Tr></Tbody></Table>,
    );
    const td = container.querySelector("td") as HTMLElement;
    expect(td).toHaveClass("px-4");
    expect(td).toHaveClass("py-2");
    expect(td).toHaveClass("text-gray-900");
    expect(td).toHaveTextContent("Cell Value");
  });

  test("full table composition renders header and rows correctly", () => {
    render(
      <Table>
        <Thead>
          <Tr>
            <Th>Name</Th>
            <Th>Status</Th>
          </Tr>
        </Thead>
        <Tbody>
          <Tr>
            <Td>Alice</Td>
            <Td>Active</Td>
          </Tr>
          <Tr>
            <Td>Bob</Td>
            <Td>Inactive</Td>
          </Tr>
        </Tbody>
      </Table>,
    );
    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByText("Status")).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();
  });
});
