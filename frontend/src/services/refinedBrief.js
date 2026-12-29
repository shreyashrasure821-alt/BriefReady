const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "include",
  "into", "is", "it", "of", "on", "or", "should", "the", "their", "this", "to", "use", "with",
]);

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function sentence(value) {
  const text = clean(value);
  if (!text) return "";
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function words(value) {
  return new Set(clean(value).toLowerCase().match(/[a-z0-9]+/g)?.filter((word) => word.length > 2 && !STOP_WORDS.has(word)) || []);
}

function alreadyCovered(candidate, source) {
  const candidateWords = words(candidate);
  const sourceWords = words(source);
  if (!candidateWords.size || !sourceWords.size) return false;
  let overlap = 0;
  for (const word of candidateWords) if (sourceWords.has(word)) overlap += 1;
  return overlap / candidateWords.size >= 0.76;
}

function answerInstruction(question, answer) {
  const q = clean(question);
  const value = clean(answer).replace(/[.!?]+$/, "");
  const subjectMatch = q.match(/\bshould\s+(?:the\s+)?([\w-]+(?:\s+[\w-]+){0,2})\s+(?:use|include|have|adopt|support|offer|provide|show|display|contain|feature)\b/i);
  const subject = subjectMatch?.[1] || "website";

  if (/colou?r|palette|colour scheme|color scheme/i.test(q)) {
    const colourWord = /\bcolour\b|\bcolour scheme\b/i.test(q) ? "colour" : "color";
    return `The ${subject} should use a ${value.toLowerCase()} ${colourWord} palette.`;
  }
  if (/visual style|design style|branding|brand identity|logo|look and feel|aesthetic/i.test(q)) {
    return `The visual design should follow ${value}.`;
  }
  if (/platform|device|ios|android|web app|browser support/i.test(q)) {
    return `The solution should target ${value}.`;
  }
  if (/timeline|deadline|delivery date|launch date|when should/i.test(q)) {
    return `Set the project delivery target to ${value}.`;
  }
  if (/budget|cost|price|spend/i.test(q)) {
    return `Use ${value} as the project budget.`;
  }
  if (/target audience|intended users|who will use|customer type/i.test(q)) {
    return `Design the project for ${value}.`;
  }
  if (/payment|checkout|payment provider/i.test(q)) {
    return `Payment processing should support ${value}.`;
  }
  if (/content|images|photos|assets|product descriptions/i.test(q)) {
    return `Use ${value} for the project content and assets.`;
  }

  const yesNo = value.match(/^(yes|no)(?:\s*[,—:-]\s*(.*))?$/i);
  const yesNoQuestion = q.match(/^(?:should|does|will|can|is|are)\s+(?:the\s+)?(.+?)\s+(include|have|support|use|offer|provide|require|feature|be)\s+(.+?)\?$/i);
  if (yesNo && yesNoQuestion) {
    const [, target, verb, object] = yesNoQuestion;
    const qualifier = yesNo[2] ? ` (${yesNo[2]})` : "";
    return `The ${target} ${yesNo[1].toLowerCase() === "yes" ? "should" : "should not"} ${verb} ${object}${qualifier}.`;
  }

  const directInstruction = /^(?:the\b|users\b|customers\b|use\b|provide\b|include\b|support\b|build\b|create\b|deliver\b|implement\b)/i.test(value)
    && /\b(?:should|must|will|needs?|include|use|provide|support|build|create|deliver|implement)\b/i.test(value);
  if (directInstruction) return sentence(value);

  const topic = q
    .replace(/[?]+$/, "")
    .replace(/^(what|which|how|when|where|who|do|does|is|are|can|will|should)\s+/i, "")
    .replace(/\s+(?:should|would|could|does|do|is|are|will|can)\b.*$/i, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .trim();
  if (topic && topic.length < 90) return `For ${topic}, use this decision: ${sentence(value)}`;
  return `Apply this project decision: ${sentence(value)}`;
}

function classification(text) {
  if (/design|style|brand|logo|colour|color|palette|visual|layout|typography|responsive/i.test(text)) return "Design Requirements";
  if (/content|image|photo|asset|copy|product description/i.test(text)) return "Content and Assets";
  if (/platform|device|framework|technology|hosting|browser|integration|api|database|security/i.test(text)) return "Technical Requirements";
  if (/feature|function|search|payment|checkout|account|booking|notification|workflow|page|include|support/i.test(text)) return "Functional Requirements";
  return "Project Objectives";
}

function clarificationItems(analysis) {
  return [
    ...(Array.isArray(analysis?.unclear_requirements) ? analysis.unclear_requirements : [])
      .filter((item) => item && typeof item === "object")
      .map((item, index) => ({
        id: `unclear-${index}`,
        question: item.clarification_question || item.ambiguity || item.description || "Clarify this requirement",
        context: item.description || item.ambiguity || "",
        priority: item.priority || "medium",
        reason: item.ambiguity || item.description || "This detail may affect the project scope.",
      })),
    ...(Array.isArray(analysis?.missing_information) ? analysis.missing_information : [])
      .filter((item) => item && typeof item === "object")
      .map((item, index) => ({
        id: `missing-${index}`,
        question: item.clarification_question || item.topic || "Clarify missing information",
        context: item.topic || item.reason || "",
        priority: item.priority || "medium",
        reason: item.reason || item.topic || "This decision has not been specified.",
      })),
  ];
}

function laterNote(answer) {
  return /\b(?:later|next\s+(?:week|month|year)|at a later date|when ready|once available|will provide|will confirm|will send)\b/i.test(answer);
}

export function buildRefinedBrief(request, analysis, answers) {
  const source = clean(request);
  const safeAnswers = answers && typeof answers === "object" && !Array.isArray(answers) ? answers : {};
  const sections = [];
  const addSection = (heading, items) => {
    if (items.length) sections.push({ heading, items });
  };

  if (source) sections.push({ heading: "Project Overview", items: [source] });

  const confirmed = Array.isArray(analysis?.confirmed_requirements) ? analysis.confirmed_requirements : [];
  const confirmedByCategory = new Map();
  const seenRequirements = new Set();
  for (const item of confirmed) {
    const description = clean(typeof item === "string" ? item : item?.description);
    if (!description || alreadyCovered(description, source)) continue;
    const key = description.toLowerCase();
    if (seenRequirements.has(key)) continue;
    seenRequirements.add(key);
    const heading = classification(description);
    if (!confirmedByCategory.has(heading)) confirmedByCategory.set(heading, []);
    confirmedByCategory.get(heading).push(sentence(description));
  }
  for (const [heading, items] of confirmedByCategory) {
    addSection(`${heading} (confirmed in original request)`, items);
  }

  const resolvedByCategory = new Map();
  const pending = [];
  const implementationNotes = [];
  const seenInstructions = new Set();
  for (const item of clarificationItems(analysis)) {
    const answer = clean(safeAnswers[item.id]);
    if (!isAnswered(answer)) {
      pending.push({ ...item, priority: clean(item.priority).toLowerCase() });
      continue;
    }
    if (laterNote(answer)) {
      implementationNotes.push(`Implementation note from the project owner: ${sentence(answer)}`);
      continue;
    }
    const instruction = answerInstruction(`${item.question} ${item.context}`, answer);
    if (!instruction || alreadyCovered(answer, source) || alreadyCovered(instruction, source)) continue;
    const key = instruction.toLowerCase();
    if (seenInstructions.has(key)) continue;
    seenInstructions.add(key);
    const heading = `${classification(`${item.question} ${item.context}`)} (project owner clarification)`;
    if (!resolvedByCategory.has(heading)) resolvedByCategory.set(heading, []);
    resolvedByCategory.get(heading).push(instruction);
  }

  for (const [heading, items] of resolvedByCategory) addSection(heading, items);
  addSection("Implementation Notes", implementationNotes);
  const priorityRank = { critical: 0, high: 1, medium: 2, low: 3 };
  pending.sort((left, right) => (priorityRank[left.priority] ?? 2) - (priorityRank[right.priority] ?? 2));
  addSection("Pending Decisions (Prioritized Clarifications)", pending.map((item) => {
    const label = item.priority ? `${item.priority[0].toUpperCase()}${item.priority.slice(1)} priority` : "Priority not assigned";
    return `${label}: ${item.question} Why this matters: ${sentence(item.reason)}`;
  }));

  return [
    "# Project Implementation Prompt",
    ...sections.flatMap(({ heading, items }) => ["", `## ${heading}`, ...items.map((item) => `- ${item}`)]),
  ].join("\n").trim();
}

function isAnswered(answer) {
  return answer !== "" && !/^(not decided|not sure yet)$/i.test(answer);
}
