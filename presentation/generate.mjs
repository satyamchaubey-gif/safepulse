import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Presentation, PresentationFile } from "@oai/artifact-tool";

const workspaceDir = "/Users/apple/safepulse";
const SKILL_DIR = "/Users/apple/.codex/plugins/cache/openai-primary-runtime/presentations/26.1004.11800/skills/presentations";
const TMP_DIR = path.join(workspaceDir, ".safe-pulse-ppt-build");
const FINAL_PPTX = path.join(workspaceDir, "deliverables", "SafePulse_Project_Presentation_Final_v2.pptx");
const { resolvePresentationFont, finalizePresentation } = await import(
  pathToFileURL(path.join(SKILL_DIR, "container_tools", "artifact_tool_utils.mjs")).href,
);

await fs.mkdir(TMP_DIR, { recursive: true });
await fs.mkdir(path.dirname(FINAL_PPTX), { recursive: true });

const font = resolvePresentationFont();
const C = {
  navy: "#071B2E", ink: "#102A43", slate: "#536579", mist: "#EEF4F8",
  white: "#FFFFFF", blue: "#2F80ED", teal: "#21B6A8", red: "#E84545",
  paleBlue: "#DDEEFF", paleTeal: "#DDF6F2", paleRed: "#FFE6E6", line: "#C9D8E3",
};

const position = (left, top, width, height) => ({ left, top, width, height });

function shape(slide, geometry, left, top, width, height, fill, line = "none", radius) {
  return slide.shapes.add({
    geometry,
    position: position(left, top, width, height),
    fill,
    line: line === "none" ? { style: "solid", fill: "none", width: 0 } : { style: "solid", fill: line, width: 1 },
    ...(radius ? { borderRadius: radius } : {}),
  });
}

function text(slide, value, left, top, width, height, opts = {}) {
  const box = shape(slide, "textbox", left, top, width, height, "none");
  box.text = value;
  box.text.style = {
    typeface: font,
    fontSize: opts.size ?? 20,
    bold: opts.bold ?? false,
    color: opts.color ?? C.ink,
    alignment: opts.align ?? "left",
    autoFit: "shrinkText",
    ...(opts.italic ? { italic: true } : {}),
  };
  return box;
}

function line(slide, left, top, width, color = C.line, height = 0) {
  return shape(slide, "line", left, top, width, height, "none", color);
}

function chip(slide, label, left, top, width, fill = C.paleBlue, color = C.blue) {
  const box = shape(slide, "roundRect", left, top, width, 34, fill, "none", "rounded-full");
  box.text = label;
  box.text.style = { typeface: font, fontSize: 14, bold: true, color, alignment: "center", autoFit: "shrinkText" };
  return box;
}

function sectionTitle(slide, eyebrow, title, body = "") {
  text(slide, eyebrow.toUpperCase(), 74, 52, 360, 26, { size: 14, bold: true, color: C.blue });
  text(slide, title, 74, 86, 900, 66, { size: 38, bold: true, color: C.navy });
  if (body) text(slide, body, 74, 160, 880, 50, { size: 20, color: C.slate });
  line(slide, 74, 228, 1132, C.line);
}

function footer(slide, n) {
  text(slide, "SafePulse  |  Prototype / MVP", 74, 678, 340, 18, { size: 11, color: C.slate });
  text(slide, String(n).padStart(2, "0"), 1140, 678, 66, 18, { size: 11, color: C.slate, align: "right" });
}

function addNotes(slide, value) {
  slide.speakerNotes.textFrame.setText(value);
}

const p = Presentation.create({ slideSize: { width: 1280, height: 720 } });

// 1. Cover
{
  const s = p.slides.add();
  s.background.fill = C.navy;
  shape(s, "ellipse", 842, 76, 360, 360, "#0C3456");
  shape(s, "ellipse", 921, 150, 220, 220, "#12446F");
  shape(s, "ellipse", 992, 220, 86, 86, C.red);
  shape(s, "ellipse", 1017, 245, 36, 36, C.white);
  shape(s, "ellipse", 745, 427, 76, 76, C.teal);
  line(s, 96, 106, 140, C.teal);
  text(s, "PERSONAL SAFETY PROTOTYPE", 96, 132, 420, 30, { size: 15, bold: true, color: C.teal });
  text(s, "SafePulse", 96, 196, 630, 82, { size: 60, bold: true, color: C.white });
  text(s, "Personal Safety &\nGuardian Network", 96, 292, 660, 104, { size: 36, bold: true, color: "#DDEEFF" });
  text(s, "A mobile MVP for SOS support, trusted contacts, safe-arrival check-ins, and guardian relationships", 96, 432, 600, 64, { size: 20, color: "#C5D7E5" });
  chip(s, "PROJECT PRESENTATION", 96, 558, 210, "#163B5D", "#DDEEFF");
  text(s, "October 2026", 96, 618, 200, 24, { size: 15, color: "#9EB6C9" });
  addNotes(s, "SafePulse is the presentation brand. The current source code uses Guardian in some interfaces. This deck presents the work as an MVP prototype and avoids claiming that unimplemented emergency integrations are live.");
}

// 2. Problem
{
  const s = p.slides.add(); s.background.fill = C.white;
  sectionTitle(s, "Context", "When safety is uncertain, people need their circle close", "SafePulse addresses the gap between a person needing help and the trusted people who should know quickly.");
  const labels = [
    ["Solo travel", "A person may feel unsafe while moving through unfamiliar places."],
    ["Missed arrival", "Family may not know when an expected check-in has been missed."],
    ["Emergency", "A stressful situation can make it hard to explain what happened or where help is needed."],
  ];
  labels.forEach(([head, body], i) => {
    const x = 74 + i * 382;
    shape(s, "rect", x, 292, 316, 200, i === 2 ? C.paleRed : C.mist, "none", "rounded-2xl");
    shape(s, "ellipse", x + 28, 322, 52, 52, i === 2 ? C.red : i === 1 ? C.teal : C.blue);
    text(s, String(i + 1).padStart(2, "0"), x + 28, 333, 52, 26, { size: 16, bold: true, color: C.white, align: "center" });
    text(s, head, x + 28, 400, 248, 30, { size: 23, bold: true, color: C.navy });
    text(s, body, x + 28, 442, 252, 58, { size: 16, color: C.slate });
  });
  text(s, "The design goal: a calm, visible path from everyday reassurance to emergency support.", 74, 566, 950, 32, { size: 24, bold: true, color: C.navy });
  footer(s, 2); addNotes(s, "This slide frames the problem without inventing market statistics. It explains why an app needs both routine check-ins and emergency tools.");
}

// 3. Solution
{
  const s = p.slides.add(); s.background.fill = C.mist;
  sectionTitle(s, "Product concept", "One safety hub, built around a trusted circle", "The prototype brings proactive safety planning and an emergency response flow into the same mobile experience.");
  shape(s, "ellipse", 493, 312, 280, 280, C.navy);
  text(s, "SafePulse\nSafety Circle", 532, 398, 202, 74, { size: 27, bold: true, color: C.white, align: "center" });
  const nodes = [
    ["SOS support", "Creates an emergency session", 108, 314, C.paleRed, C.red],
    ["Trusted contacts", "Stores the people to notify", 876, 314, C.paleBlue, C.blue],
    ["Safe arrival", "Plans a destination check-in", 181, 539, C.paleTeal, C.teal],
    ["Guardian links", "Connects guardian and child accounts", 806, 539, C.paleBlue, C.blue],
  ];
  nodes.forEach(([head, body, x, y, fill, accent]) => {
    const node = shape(s, "roundRect", x, y, 272, 116, fill, "none", "rounded-2xl");
    text(s, head, x + 22, y + 22, 226, 28, { size: 19, bold: true, color: accent });
    text(s, body, x + 22, y + 61, 226, 34, { size: 14, color: C.slate });
    s.shapes.connect(node, shape(s, "ellipse", 615, 448, 1, 1, "none"), { kind: "straight", line: { style: "solid", fill: C.line, width: 2 } });
  });
  footer(s, 3); addNotes(s, "The solution is a personal safety circle. The features shown are all represented in the project UI or data model; actual notification delivery remains a future capability.");
}

// 4. Mobile experience
{
  const s = p.slides.add(); s.background.fill = C.white;
  sectionTitle(s, "Prototype experience", "The mobile app covers the full safety journey", "The UI includes account access, a dashboard, SOS screens, routine safety tools, and history.");
  const screens = [
    ["Account", "Sign up\nLog in", C.paleBlue, C.blue], ["Home", "Safety status\nSOS entry", C.paleTeal, C.teal],
    ["SOS", "Countdown\nActive status", C.paleRed, C.red], ["Circle", "Contacts\nGuardians", C.paleBlue, C.blue],
    ["Check-in", "Expected arrival\nCompletion", C.paleTeal, C.teal], ["History", "Emergency log\nProfile", C.mist, C.slate],
  ];
  screens.forEach(([head, body, fill, accent], i) => {
    const col = i % 3; const row = Math.floor(i / 3); const x = 166 + col * 332; const y = 285 + row * 172;
    shape(s, "roundRect", x, y, 228, 126, C.navy, "none", "rounded-2xl");
    shape(s, "roundRect", x + 15, y + 16, 198, 94, fill, "none", "rounded-xl");
    text(s, head, x + 33, y + 34, 154, 28, { size: 20, bold: true, color: accent });
    text(s, body, x + 33, y + 69, 154, 36, { size: 14, color: C.slate });
  });
  text(s, "Prototype UI screens are implemented, but several navigation and integration paths still need completion before production use.", 170, 627, 940, 26, { size: 16, color: C.slate, align: "center" });
  footer(s, 4); addNotes(s, "The project contains these dedicated mobile screens. The statement avoids saying that every screen is fully functional because the build and some routes need fixes.");
}

// 5. SOS flow
{
  const s = p.slides.add(); s.background.fill = C.navy;
  text(s, "SOS emergency flow", 74, 58, 610, 48, { size: 40, bold: true, color: C.white });
  text(s, "Designed to move from an immediate action to an accountable emergency record", 74, 118, 790, 32, { size: 19, color: "#C5D7E5" });
  const steps = [
    ["1", "Trigger SOS", "Create a new emergency session"],
    ["2", "Activate", "Confirm the active emergency state"],
    ["3", "Update location", "Record location data during the event"],
    ["4", "Resolve or cancel", "Close the event when the person is safe"],
  ];
  const boxes = [];
  steps.forEach(([num, head, body], i) => {
    const x = 74 + i * 288;
    const b = shape(s, "roundRect", x, 250, 230, 178, i === 0 ? "#4B1F29" : "#103350", "none", "rounded-2xl"); boxes.push(b);
    shape(s, "ellipse", x + 22, 274, 44, 44, i === 0 ? C.red : C.teal);
    text(s, num, x + 22, 284, 44, 22, { size: 16, bold: true, color: C.white, align: "center" });
    text(s, head, x + 22, 336, 180, 28, { size: 20, bold: true, color: C.white });
    text(s, body, x + 22, 376, 186, 42, { size: 14, color: "#C5D7E5" });
    if (i > 0) s.shapes.connect(boxes[i - 1], b, { kind: "straight", fromSide: "right", toSide: "left", line: { style: "solid", fill: "#5F86A5", width: 2 }, tail: { type: "arrow", width: "sm", length: "sm" } });
  });
  chip(s, "PLANNED PRODUCTION CAPABILITY", 74, 534, 330, "#163B5D", "#DDEEFF");
  text(s, "Verified contact notifications and emergency-service integration are not implemented in the current codebase.", 74, 582, 940, 40, { size: 18, color: "#DDEEFF" });
  footer(s, 5); addNotes(s, "The server has endpoints for triggering, activating, updating location, resolving and cancelling emergency sessions. Real notification delivery and emergency service calling are not implemented, so this is explicitly identified as planned.");
}

// 6. Routine protection
{
  const s = p.slides.add(); s.background.fill = C.white;
  sectionTitle(s, "Everyday protection", "Safety starts before an emergency", "SafePulse includes proactive tools for planning a trip and identifying the people who matter most.");
  shape(s, "roundRect", 74, 285, 532, 252, C.paleTeal, "none", "rounded-2xl");
  shape(s, "ellipse", 108, 323, 72, 72, C.teal);
  text(s, "Safe arrival", 210, 322, 280, 34, { size: 28, bold: true, color: C.navy });
  text(s, "Set a destination\nChoose an expected-arrival time\nMark the check-in complete", 210, 376, 300, 90, { size: 18, color: C.slate });
  text(s, "The data model stores destination coordinates, timing, and status.", 108, 486, 410, 30, { size: 14, color: C.teal, bold: true });
  shape(s, "roundRect", 674, 285, 532, 252, C.paleBlue, "none", "rounded-2xl");
  shape(s, "ellipse", 708, 323, 72, 72, C.blue);
  text(s, "Trusted contacts", 810, 322, 300, 34, { size: 28, bold: true, color: C.navy });
  text(s, "Add key people\nPrioritize their contact details\nStore notification preferences", 810, 376, 318, 90, { size: 18, color: C.slate });
  text(s, "Delivery channels are planned in the database but are not sent by a provider yet.", 708, 486, 438, 30, { size: 14, color: C.blue, bold: true });
  footer(s, 6); addNotes(s, "Check-ins and emergency contacts are implemented as API and UI concepts. The database includes notification preferences, but the project does not yet call a notification provider.");
}

// 7. Guardian
{
  const s = p.slides.add(); s.background.fill = C.mist;
  text(s, "GUARDIAN CIRCLE", 74, 52, 360, 26, { size: 14, bold: true, color: C.blue });
  text(s, "A linked safety network for guardians and\nchildren", 74, 86, 940, 112, { size: 38, bold: true, color: C.navy });
  text(s, "The relationship model supports an invitation, a response, and an active connection.", 74, 210, 900, 32, { size: 20, color: C.slate });
  line(s, 74, 260, 1132, C.line);
  const guardian = shape(s, "roundRect", 108, 328, 280, 124, C.navy, "none", "rounded-2xl");
  text(s, "Guardian account", 142, 352, 190, 28, { size: 23, bold: true, color: C.white });
  text(s, "Requests a relationship", 142, 394, 194, 26, { size: 15, color: "#C5D7E5" });
  const request = shape(s, "roundRect", 500, 328, 280, 124, C.white, C.line, "rounded-2xl");
  text(s, "Relationship request", 534, 352, 190, 28, { size: 22, bold: true, color: C.blue });
  text(s, "Pending then active", 534, 394, 194, 26, { size: 15, color: C.slate });
  const child = shape(s, "roundRect", 892, 328, 280, 124, C.teal, "none", "rounded-2xl");
  text(s, "Child account", 926, 352, 190, 28, { size: 23, bold: true, color: C.white });
  text(s, "Accepts or declines", 926, 394, 194, 26, { size: 15, color: C.white });
  s.shapes.connect(guardian, request, { kind: "straight", fromSide: "right", toSide: "left", line: { style: "solid", fill: C.blue, width: 3 }, tail: { type: "arrow", width: "med", length: "med" } });
  s.shapes.connect(request, child, { kind: "straight", fromSide: "right", toSide: "left", line: { style: "solid", fill: C.teal, width: 3 }, tail: { type: "arrow", width: "med", length: "med" } });
  text(s, "Current scope: the backend supports this flow. The child-facing mobile response screen still needs to be added.", 164, 552, 950, 30, { size: 18, color: C.slate, align: "center" });
  footer(s, 7); addNotes(s, "The guardian relationship schema has PENDING, ACTIVE and REVOKED statuses. The server supports sending and responding to invitations. The mobile UI currently lets a guardian invite and list children but does not include the child response interface.");
}

// 8. Architecture
{
  const s = p.slides.add(); s.background.fill = C.white;
  sectionTitle(s, "System architecture", "A mobile client, REST API, and relational data foundation", "The intended architecture separates user experience, authentication, business logic, and stored safety records.");
  const phone = shape(s, "roundRect", 98, 290, 244, 200, C.navy, "none", "rounded-2xl");
  text(s, "Mobile app", 128, 326, 180, 34, { size: 25, bold: true, color: C.white });
  text(s, "React Native\nExpo Router\nZustand\nSecure Store", 128, 376, 150, 90, { size: 16, color: "#C5D7E5" });
  const api = shape(s, "roundRect", 518, 290, 244, 200, C.paleBlue, "none", "rounded-2xl");
  text(s, "REST API", 548, 326, 160, 34, { size: 25, bold: true, color: C.blue });
  text(s, "Express\nTypeScript\nJWT authentication\nSafety workflows", 548, 376, 172, 90, { size: 16, color: C.slate });
  const db = shape(s, "roundRect", 938, 290, 244, 200, C.paleTeal, "none", "rounded-2xl");
  text(s, "Data layer", 968, 326, 160, 34, { size: 25, bold: true, color: C.teal });
  text(s, "Prisma ORM\nPostgreSQL\nSafety records\nRelationship data", 968, 376, 180, 90, { size: 16, color: C.slate });
  s.shapes.connect(phone, api, { kind: "straight", fromSide: "right", toSide: "left", line: { style: "solid", fill: C.blue, width: 3 }, tail: { type: "arrow", width: "med", length: "med" } });
  s.shapes.connect(api, db, { kind: "straight", fromSide: "right", toSide: "left", line: { style: "solid", fill: C.teal, width: 3 }, tail: { type: "arrow", width: "med", length: "med" } });
  chip(s, "PLANNED DEVICE SERVICES", 98, 553, 258, C.mist, C.slate);
  text(s, "GPS location and push notifications are intended integrations. The prototype needs completed provider integration and production hardening.", 98, 600, 1040, 30, { size: 17, color: C.slate });
  footer(s, 8); addNotes(s, "This slide reflects the dependencies in package manifests and the backend API entry point. Expo Location and Expo Notifications are intended client capabilities, but notification delivery has not been implemented.");
}

// 9. Data model / endpoints
{
  const s = p.slides.add(); s.background.fill = C.mist;
  sectionTitle(s, "Data model and API", "Safety records have clear ownership and lifecycle states", "The database is designed to preserve identity, contacts, emergency sessions, location updates, check-ins, and device records.");
  const left = ["User + Profile", "EmergencyContact", "GuardianChildRelationship", "Device"];
  const right = ["EmergencySession", "LocationUpdate", "CheckIn", "Notification + AccessToken"];
  left.forEach((label, i) => { shape(s, "roundRect", 116, 290 + i * 60, 336, 42, C.white, C.line, "rounded-xl"); text(s, label, 140, 300 + i * 60, 290, 20, { size: 16, bold: true, color: C.ink }); });
  right.forEach((label, i) => { shape(s, "roundRect", 522, 290 + i * 60, 336, 42, i === 0 ? C.paleRed : C.white, i === 0 ? "#FFB7B7" : C.line, "rounded-xl"); text(s, label, 546, 300 + i * 60, 290, 20, { size: 16, bold: true, color: i === 0 ? C.red : C.ink }); });
  shape(s, "roundRect", 930, 290, 222, 252, C.navy, "none", "rounded-2xl");
  text(s, "API groups", 958, 320, 158, 30, { size: 23, bold: true, color: C.white });
  text(s, "auth\nprofile\ndevices\ncontacts\nguardian\nemergency\ncheck-ins", 958, 372, 150, 152, { size: 17, color: "#C5D7E5" });
  text(s, "Notification entities already exist in the schema. Provider delivery remains a roadmap item.", 116, 584, 760, 30, { size: 17, color: C.slate });
  footer(s, 9); addNotes(s, "This is a readable abstraction of the Prisma schema and Express route groups. It deliberately avoids claiming notifications have a real sending mechanism.");
}

// 10. Status and roadmap
{
  const s = p.slides.add(); s.background.fill = C.navy;
  text(s, "MVP status and roadmap", 74, 58, 700, 48, { size: 40, bold: true, color: C.white });
  text(s, "A clear path from prototype to a dependable safety product", 74, 118, 720, 32, { size: 19, color: "#C5D7E5" });
  shape(s, "roundRect", 74, 220, 372, 322, "#103350", "none", "rounded-2xl");
  text(s, "Current prototype", 108, 256, 250, 32, { size: 25, bold: true, color: C.teal });
  text(s, "Mobile feature screens\nREST route structure\nAuthentication design\nPrisma data model\nStored safety records", 108, 316, 280, 164, { size: 18, color: "#DDEEFF" });
  shape(s, "roundRect", 500, 220, 706, 322, C.white, "none", "rounded-2xl");
  text(s, "Priority next steps", 538, 256, 260, 32, { size: 25, bold: true, color: C.navy });
  const steps = ["Fix build issues and route mismatches", "Strengthen ownership checks and role authorization", "Complete active-session persistence and navigation", "Integrate notification delivery with consent controls", "Add testing, monitoring, privacy safeguards, and deployment"]; 
  steps.forEach((item, i) => { shape(s, "ellipse", 540, 322 + i * 38, 22, 22, i === 0 ? C.red : C.blue); text(s, String(i + 1), 540, 325 + i * 38, 22, 14, { size: 11, bold: true, color: C.white, align: "center" }); text(s, item, 578, 322 + i * 38, 570, 24, { size: 17, color: C.ink }); });
  text(s, "SafePulse aims to make personal safety support more accessible through a trusted digital safety circle.", 74, 604, 1030, 36, { size: 22, bold: true, color: C.white });
  footer(s, 10); addNotes(s, "Close with an honest MVP status. The source currently fails TypeScript checks in both mobile and server packages, so stabilization and security work are the immediate priorities.");
}

const candidatePath = path.join(TMP_DIR, "SafePulse_Project_Presentation.draft.pptx");
await (await PresentationFile.exportPptx(p)).save(candidatePath);

const requirements = {
  explicitTotalSlideCount: 10,
  requiredNativeTableOwnerSlides: [],
  requiredNativeChartOwnerSlides: [],
};
const result = await finalizePresentation({
  ...requirements,
  workspaceDir,
  candidatePath,
  finalPath: FINAL_PPTX,
  pythonExecutable: process.env.RUNTIME_PYTHON,
  integrityValidatorPath: path.join(SKILL_DIR, "container_tools", "inspect_presentation_package_integrity.py"),
  layoutValidatorPath: path.join(SKILL_DIR, "container_tools", "inspect_presentation_layout_geometry.py"),
  layoutArgs: ["--expected-slide-size-emu", "12192000,6858000", "--validate-bullet-geometry", "--validate-heading-fit"],
  fontPolicy: { basis: "design", families: [font] },
  verifyArtifactToolImport: true,
  receiptPath: path.join(TMP_DIR, "SafePulse_Project_Presentation_Final_v2.validation.json"),
});

const montage = await p.export({ format: "webp", montage: true, scale: 1 });
await fs.writeFile(path.join(TMP_DIR, "SafePulse_Project_Presentation.montage.webp"), new Uint8Array(await montage.arrayBuffer()));
console.log(JSON.stringify({ font, candidatePath, finalPath: FINAL_PPTX, result }, null, 2));
