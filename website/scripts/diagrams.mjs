// Draws the documentation diagrams and writes them as PNG files to docs/images/.
// Run from website/: npm run diagrams. Commit the PNG files with any change here. Text is drawn
// with the fonts of the machine that runs this, so the files are committed rather than rebuilt.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const output = fileURLToPath(new URL("../../docs/images", import.meta.url));

const sans = "Helvetica Neue, Helvetica, Arial, sans-serif";
const mono = "Menlo, DejaVu Sans Mono, monospace";
// Ink and amber (ADR 0199): solid colours only, no gradients.
const colours = {
  amber: "#b45309",
  apricot: "#eb9a4b",
  sand: "#e6bd93",
  steel: "#7d8b99",
  slate: "#52606d",
};

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function text(
  x,
  y,
  value,
  { size = 28, colour = "#c9ccd6", weight = 400, anchor = "middle", font = sans } = {},
) {
  return `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${colour}" text-anchor="${anchor}">${escape(value)}</text>`;
}

/** A rounded card with a coloured top edge, a title and centred lines below it. */
function card(x, y, w, h, colour, title, lines = [], { dashed = false, code = false } = {}) {
  const middle = x + w / 2;
  const solid = colours[colour];
  return [
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#27333f" filter="url(#shadow)"/>`,
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${solid}" fill-opacity="0.14" stroke="${solid}" stroke-width="2.5"${dashed ? ' stroke-dasharray="10 7"' : ""}/>`,
    `<rect x="${x + 24}" y="${y}" width="${w - 48}" height="5" rx="2.5" fill="${solid}"/>`,
    text(middle, y + 44, title, { size: 28, colour: "#ffffff", weight: 700 }),
    ...lines.map((line, index) =>
      text(middle, y + 86 + index * 34, line, code ? { size: 22, font: mono } : { size: 25 }),
    ),
  ].join("");
}

function arrow(points, { label, at, dashed = false } = {}) {
  const path = points.map(([x, y], index) => `${index ? "L" : "M"}${x} ${y}`).join(" ");
  return [
    `<path d="${path}" fill="none" stroke="#8f97b3" stroke-width="3" stroke-linejoin="round" marker-end="url(#head)"${dashed ? ' stroke-dasharray="9 7"' : ""}/>`,
    label ? text(at[0], at[1], label, { size: 24, colour: "#aab1c8" }) : "",
  ].join("");
}

function canvas(width, height, title, subtitle, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity="0.45"/></filter>
<marker id="head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#8f97b3"/></marker>
</defs>
<rect width="${width}" height="${height}" rx="24" fill="#1f2933"/>
<text x="56" y="70" font-family="${sans}" font-size="46" font-weight="700" fill="#f7f5f0">${escape(title)}</text>
${text(56, 104, subtitle, { size: 25, anchor: "start", colour: "#9aa1b8" })}
${body}
</svg>`;
}

const diagrams = {
  pipeline: canvas(
    1400,
    640,
    "From TypeSpec to a server",
    "Design: both styles read one intermediate model",
    [
      card(56, 270, 250, 150, "amber", "TypeSpec", ["your .tsp files", "and HTTP library"]),
      arrow(
        [
          [306, 345],
          [394, 345],
        ],
        { label: "collect", at: [350, 330] },
      ),
      card(400, 250, 300, 190, "steel", "Intermediate model", [
        "services, operations",
        "types, authentication",
        "no C# in it",
      ]),
      arrow([
        [700, 290],
        [750, 290],
        [750, 200],
        [814, 200],
      ]),
      arrow([
        [700, 345],
        [814, 345],
      ]),
      arrow([
        [700, 400],
        [750, 400],
        [750, 490],
        [814, 490],
      ]),
      card(820, 145, 250, 110, "sand", "Shared renderer", ["models, services"]),
      card(820, 290, 250, 110, "sand", "Minimal API", ["route groups"]),
      card(820, 435, 250, 110, "sand", "Controllers", ["controller classes"]),
      arrow([
        [1070, 200],
        [1110, 200],
        [1110, 345],
        [1144, 345],
      ]),
      arrow([
        [1070, 345],
        [1144, 345],
      ]),
      arrow([
        [1070, 490],
        [1110, 490],
        [1110, 345],
        [1144, 345],
      ]),
      card(1150, 270, 200, 150, "apricot", "C# files", [".NET 11", "C# 15"]),
      text(700, 600, "A style option picks Minimal API or controllers", {
        colour: "#9aa1b8",
        size: 24,
      }),
    ].join(""),
  ),

  projects: canvas(
    1400,
    700,
    "Your code and generated code",
    "Design: generated files are rebuilt, your files are created once",
    [
      card(56, 150, 560, 460, "steel", "Generated project", []),
      text(336, 232, "rebuilt on every compile", { colour: "#9aa1b8" }),
      ...[
        "Models and result unions",
        "Service interfaces",
        "Endpoints or controllers",
        "Validation, JSON, errors, OpenAPI",
        "Authentication and policies",
      ].map(
        (line, i) =>
          `<rect x="96" y="${262 + i * 62}" width="480" height="46" rx="10" fill="#364553"/>` +
          text(336, 292 + i * 62, line),
      ),
      card(784, 150, 560, 460, "amber", "Host project", [], { dashed: true }),
      text(1064, 232, "created once, never overwritten", { colour: "#9aa1b8" }),
      ...[
        "Your service implementations",
        "Program.cs",
        "Service registration",
        "Settings and secrets",
        "Tests (optional)",
      ].map(
        (line, i) =>
          `<rect x="824" y="${262 + i * 62}" width="480" height="46" rx="10" fill="#4a3423"/>` +
          text(1064, 292 + i * 62, line),
      ),
      arrow(
        [
          [784, 380],
          [624, 380],
        ],
        { label: "references", at: [700, 364] },
      ),
      text(
        700,
        665,
        "emitter-output-dir holds the generated project; host-output-dir holds yours",
        { colour: "#9aa1b8", size: 24 },
      ),
    ].join(""),
  ),

  "request-flow": canvas(
    1400,
    620,
    "How a request flows",
    "Design: your service returns one case of a union, and generated code turns it into HTTP",
    [
      card(56, 230, 220, 130, "slate", "Request", ["GET /widgets/7"], { code: true }),
      arrow([
        [276, 295],
        [334, 295],
      ]),
      card(340, 230, 240, 130, "steel", "Generated", ["bind, validate"]),
      arrow([
        [580, 295],
        [638, 295],
      ]),
      card(644, 210, 300, 170, "amber", "Your service", ['ReadAsync("7", ct)', "business logic"], {
        dashed: true,
      }),
      arrow([
        [944, 295],
        [1002, 295],
      ]),
      card(1008, 210, 336, 170, "sand", "ReadWidgetResult", ["Ok(Widget)", "NotFound(Error)"], {
        code: true,
      }),
      arrow([
        [1176, 380],
        [1176, 450],
      ]),
      card(1008, 456, 336, 110, "steel", "Generated switch", ["200 or 404"]),
      arrow(
        [
          [1008, 511],
          [166, 511],
          [166, 368],
        ],
        { label: "response", at: [700, 545] },
      ),
      arrow(
        [
          [460, 360],
          [460, 440],
        ],
        { dashed: true },
      ),
      text(460, 470, "invalid input: 400 problem details", { colour: "#eb9a4b", size: 24 }),
    ].join(""),
  ),

  "release-flow": canvas(
    1400,
    440,
    "How a release happens",
    "A version tag creates a GitHub release and updates the site; a stable one also publishes to npm",
    [
      ["amber", "Notes", ["pull request", "and version"]],
      ["steel", "Review", ["Claude Opus", "and CI"]],
      ["sand", "Merge", ["to main"]],
      ["apricot", "Tag", ["vX.Y.Z"]],
      ["amber", "Release", ["GitHub, npm", "and site"]],
    ]
      .map(([colour, title, lines], i) => {
        const x = 56 + i * 272;
        const next = [
          [x + 200, 260],
          [x + 266, 260],
        ];
        return card(x, 180, 200, 160, colour, title, lines) + (i < 4 ? arrow(next) : "");
      })
      .join(""),
  ),
};

mkdirSync(output, { recursive: true });
for (const [name, svg] of Object.entries(diagrams)) {
  await sharp(Buffer.from(svg), { density: 144 })
    .png({ compressionLevel: 9, palette: true, quality: 95 })
    .toFile(join(output, `${name}.png`));
  console.log(`${name}.png`);
}
