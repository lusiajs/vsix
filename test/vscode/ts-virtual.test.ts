import { describe, expect, test } from "bun:test";
import { virtualScript } from "../../src/ts/virtual.ts";
import { realHost } from "../support/real-host.ts";

const SOURCE = `<script>
import { variable } from "lusiajs";
const user = { name: "Ada" };
const count = variable(0);
</script>

<div class="card" title="a {b}">
  <!-- {ignored} -->
  <p>{user.name}</p>
  <p>{count.value} {user.age}</p>
</div>

<style>
.card { display: flex; }
</style>
`;

describe("virtualScript", () => {
  const virtual = virtualScript(realHost, SOURCE);

  test("keeps the length and the line breaks of the component", () => {
    expect(virtual.text.length).toBe(SOURCE.length);
    expect(virtual.text.split("\n").length).toBe(SOURCE.split("\n").length);
  });

  test("copies the script as it is", () => {
    expect(virtual.text).toContain('const user = { name: "Ada" };');
    expect(virtual.scriptSpans).toEqual([
      {
        start: SOURCE.indexOf("<script>") + "<script>".length,
        end: SOURCE.indexOf("</script>"),
      },
    ]);
  });

  test("blanks the markup and the style", () => {
    expect(virtual.text).not.toContain("card");
    expect(virtual.text).not.toContain("display");
    expect(virtual.text).not.toContain("<p>");
  });

  test("keeps each markup expression as code, at its own offsets", () => {
    expect(virtual.text).toContain("(user.name)");
    expect(virtual.text).toContain("(count.value)");
    expect(virtual.text).toContain("(user.age)");
    expect(virtual.expressionSpans).toContainEqual({
      start: SOURCE.indexOf("user.name"),
      end: SOURCE.indexOf("user.name") + "user.name".length,
    });
  });

  test("ignores quoted attribute values and comments", () => {
    expect(virtual.text).not.toContain("(b)");
    expect(virtual.text).not.toContain("ignored");
  });
});

describe("virtualScript separators", () => {
  test("separates expressions whose gap has blank space", () => {
    expect(virtualScript(realHost, "<p>{a} {b}</p>").text).toContain(");(");
  });

  test("joins expressions that are back to back so they cannot become a call", () => {
    expect(virtualScript(realHost, "<p>{a}{b}</p>").text).not.toContain(")(");
    expect(virtualScript(realHost, "<p>{a}\n{b}</p>").text).not.toContain(")(");
  });
});

describe("virtualScript spread", () => {
  test("{...object} is checked as the object, at the same offsets", () => {
    const source = "<p {...rest} use={[a, ...b]}>x</p>";
    const { text } = virtualScript(realHost, source);
    expect(text).toHaveLength(source.length);
    expect(text).toContain("(   rest)");
    expect(text).toContain("([a, ...b])");
  });
});

describe("virtualScript new attributes and tags", () => {
  test("class:NAME and style:NAME expressions are checked as TypeScript", () => {
    const source = '<div class:active={isOn} class:w-1/2={half} style:--gap={g}>x</div>';
    const { text } = virtualScript(realHost, source);
    expect(text).toHaveLength(source.length);
    expect(text).toContain(";(isOn)");
    expect(text).toContain(";(half)");
    expect(text).toContain(";(g)");
  });

  test("RENDER expressions and the LOADING part of an img are checked as TypeScript", () => {
    const source = [
      "<RENDER {view}>x</RENDER>",
      '<img src={u}>',
      "  <LOADING>",
      "    <p>{loadingText}</p>",
      "  </LOADING>",
      "</img>",
    ].join("\n");
    const { text } = virtualScript(realHost, source);
    expect(text).toHaveLength(source.length);
    expect(text).toContain(";(view)");
    expect(text).toContain(";(u)");
    expect(text).toContain(";(loadingText)");
  });
});

describe("virtualScript flow names", () => {
  test("reads the as name of a CATCH branch", () => {
    const source = "<TRY>\n<p>{a}</p>\n<CATCH as={error}>\n<p>{error.message}</p>\n</TRY>";
    expect(virtualScript(realHost, source).flowNames).toEqual([
      { name: "error", kind: "item" },
    ]);
  });

  test("reads the list, item, index and for names", () => {
    const source = [
      "<EACH {rows} as={row} index={position} key={row.id}>",
      "  <span>{row.label}</span>",
      "</EACH>",
      '<EACH {letters} as="{letter}"><i>{letter}</i></EACH>',
      "<FOR {i} from={0} to={10} step={1}>{i}</FOR>",
    ].join("\n");
    expect(virtualScript(realHost, source).flowNames).toEqual([
      { name: "row", kind: "item", list: "rows" },
      { name: "position", kind: "index" },
      { name: "letter", kind: "item", list: "letters" },
      { name: "i", kind: "number" },
    ]);
  });
});

describe("virtualScript tolerance", () => {
  test("survives an expression that never closes", () => {
    const source = "<p>{user.name</p><p>{user.age}</p>";
    const virtual = virtualScript(realHost, source);
    expect(virtual.text.length).toBe(source.length);
    expect(virtual.text).toContain(";user.name");
    expect(virtual.text).toContain("(user.age)");
    expect(virtual.text).not.toContain("</p>");
  });

  test("survives a self-closing flow tag", () => {
    const source = "<EACH {rows} as={row} />";
    const virtual = virtualScript(realHost, source);
    expect(virtual.text.length).toBe(source.length);
    expect(virtual.flowNames).toEqual([
      { name: "row", kind: "item", list: "rows" },
    ]);
  });

  test("does not read expressions out of the style section", () => {
    const source = "<style>\n.a { display: flex; }\n</style>";
    const virtual = virtualScript(realHost, source);
    expect(virtual.text.length).toBe(source.length);
    expect(virtual.expressionSpans).toEqual([]);
    expect(virtual.text).not.toContain("display");
  });
});
