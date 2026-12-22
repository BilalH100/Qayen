const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const knowledge = require("../lib/assistant-knowledge.fr.json");

function loadAssistantRoute(
  fetchBackend,
  fetchOllama = async () => Response.json({}, { status: 503 }),
  env = {},
  logger = console,
) {
  const file = path.resolve(__dirname, "../app/api/assistant/route.ts");
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  const fetch = (url, options) => String(url).endsWith("/api/chat")
    ? fetchOllama(url, options)
    : fetchBackend(url, options);
  vm.runInNewContext(source, {
    module,
    exports: module.exports,
    process: { env },
    fetch,
    AbortSignal,
    URL,
    console: logger,
    require(name) {
      if (name === "next/server") return { NextResponse: { json: Response.json } };
      if (name === "@/lib/assistant-knowledge.fr.json") return { __esModule: true, default: knowledge };
      throw new Error(`Unexpected import: ${name}`);
    },
  }, { filename: file });
  return module.exports.POST;
}

function assistantRequest(body) {
  return new Request("http://localhost/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("assistant knowledge base includes every supplied FAQ and scripted exchange", () => {
  assert.equal(knowledge.sourceLanguage, "fr");
  assert.equal(knowledge.faqs.length, 40);
  assert.equal(knowledge.dialogue.length, 31);
  assert.ok(knowledge.fallback.length > 0);
  assert.ok(knowledge.sourceText.includes("FAQ – Partie 2"));
  assert.ok(knowledge.sourceText.includes("INTENTION 10 – Contact et assistance"));
});

test("assistant answers retain complete French source entries", () => {
  const mission = knowledge.faqs.find((entry) => entry.question.includes("Quelle est la mission"));
  const pharmacyBenefits = knowledge.faqs.find((entry) => entry.question.includes("Quels avantages") && entry.question.includes("pharmacies"));
  const prescriptionDialogue = knowledge.dialogue.find((entry) => entry.question.includes("envoyer mon ordonnance"));

  assert.match(mission.answer, /plus simple, plus transparent et plus efficace/);
  assert.match(pharmacyBenefits.answer, /Optimiser leurs relations avec les distributeurs/);
  assert.match(prescriptionDialogue.answer, /règles applicables/);
});

test("pharmacy availability replies distinguish unknown stock from available stock", async () => {
  const post = loadAssistantRoute(async (url) => {
    assert.match(String(url), /pharmacies\/assistant-search/);
    return Response.json({
      medications: [{ id: 8, name: "Doliprane 1000 mg", match_score: 100 }],
      pharmacies: [{
        id: 12, name: "Pharmacie Centrale", address: "12 Rue Exemple", city: "Rabat",
        phone: "0537000000", availability_status: "unknown",
      }],
    });
  });
  const response = await post(assistantRequest({
    language: "fr",
    messages: [{ role: "user", content: "Où trouver Doliprane à Rabat ?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-fallback");
  assert.match(result.reply, /informations de stock.*manquent/i);
  assert.doesNotMatch(result.reply, /indique.*disponible/i);
  assert.match(result.reply, /Pharmacie Centrale/);
});

test("near-me questions pass only validated user coordinates to the pharmacy database", async () => {
  let queriedURL;
  const post = loadAssistantRoute(async (url) => {
    queriedURL = new URL(String(url));
    return Response.json({ medications: [], pharmacies: [] });
  });
  const response = await post(assistantRequest({
    language: "fr",
    location: { latitude: 34.02, longitude: -6.84 },
    messages: [{ role: "user", content: "Quelles pharmacies près de moi ?" }],
  }));

  assert.equal(response.status, 200);
  assert.equal(queriedURL.searchParams.get("lat"), "34.02");
  assert.equal(queriedURL.searchParams.get("lon"), "-6.84");
});

test("French pharmacy existence and named-pharmacy questions use the database", async () => {
  const queries = [];
  const post = loadAssistantRoute(async (url) => {
    queries.push(new URL(String(url)).searchParams.get("q"));
    return Response.json({ medications: [], pharmacies: [] });
  });

  for (const question of [
    "Quelle pharmacies existent t ilss ?",
    "Y a-t-il une pharmacie qui s'appelle Fabi Pharm ?",
  ]) {
    const response = await post(assistantRequest({
      language: "fr",
      messages: [{ role: "user", content: question }],
    }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).source, "database-fallback");
  }
  assert.equal(queries.length, 2);
  assert.match(queries[1], /Fabi Pharm/i);
});

test("generic nearby questions without location access ask for a city instead of listing unrelated pharmacies", async () => {
  const post = loadAssistantRoute(async () => Response.json({
    medications: [],
    pharmacies: [{ id: 1, name: "Pharmacie Centrale", city: "Rabat" }],
  }));
  const response = await post(assistantRequest({
    language: "fr",
    messages: [{ role: "user", content: "Quelles pharmacies sont proches de moi ?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.match(result.reply, /Dans quelle ville ou quel quartier/);
});

test("a named city in a nearby-pharmacy question does not attach browser coordinates", async () => {
  let queriedURL;
  const post = loadAssistantRoute(async (url) => {
    queriedURL = new URL(String(url));
    return Response.json({ medications: [], pharmacies: [] });
  });
  const response = await post(assistantRequest({
    language: "fr",
    messages: [{ role: "user", content: "Quelles pharmacies sont proches de moi à Meknes Hamria ?" }],
  }));

  assert.equal(response.status, 200);
  assert.equal(queriedURL.searchParams.has("lat"), false);
  assert.equal(queriedURL.searchParams.has("lon"), false);
  assert.equal(queriedURL.searchParams.get("city"), "Meknes Hamria");
  assert.doesNotMatch(queriedURL.searchParams.get("q"), /Meknes Hamria/i);
});

test("standalone pharmacy questions do not inherit an unrelated prior search", async () => {
  let queriedURL;
  const post = loadAssistantRoute(async (url) => {
    queriedURL = new URL(String(url));
    return Response.json({ medications: [], pharmacies: [] });
  });
  const response = await post(assistantRequest({
    language: "fr",
    messages: [
      { role: "user", content: "Y a-t-il une pharmacie qui s'appelle Fabi Pharm ?" },
      { role: "assistant", content: "Je vérifie." },
      { role: "user", content: "Quelles pharmacies sont à Meknes Hamria ?" },
    ],
  }));

  assert.equal(response.status, 200);
  assert.equal(queriedURL.searchParams.get("city"), "Meknes Hamria");
  assert.doesNotMatch(queriedURL.searchParams.get("q"), /Meknes Hamria/i);
  assert.doesNotMatch(queriedURL.searchParams.get("q"), /Fabi Pharm/i);
});

test("English medication questions use the database and preserve availability data", async () => {
  const post = loadAssistantRoute(async (url) => {
    assert.doesNotMatch(String(url), /translate/);
    const searchURL = new URL(String(url));
    assert.equal(searchURL.searchParams.get("q"), "Where can I find Doliprane");
    assert.equal(searchURL.searchParams.get("city"), "Rabat");
    return Response.json({
      medications: [{ id: 8, name: "Doliprane 1000 mg", match_score: 100 }],
      pharmacies: [{
        id: 12, name: "Pharmacie Centrale", address: "12 Rue Exemple", city: "Rabat",
        phone: "0537000000", distance_km: 1.2, availability_status: "available", quantity: 4,
      }],
    });
  });
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Where can I find Doliprane in Rabat?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.match(result.reply, /Qayen's stock records list Doliprane 1000 mg/);
  assert.match(result.reply, /Pharmacie Centrale/);
  assert.match(result.reply, /Recorded quantity: 4/);
  assert.match(result.reply, /1\.2 km away/);
});

test("medication identity questions use catalog data and reply in the question language", async () => {
  const cases = [
    {
      language: "fr",
      question: "What is Doliprane?",
      reply: "Qayen's medication catalog includes Doliprane.",
    },
    {
      language: "en",
      question: "C'est quoi Doliprane ?",
      reply: "Le catalogue Qayen contient Doliprane.",
    },
    {
      language: "en",
      question: "ما هو دواء Doliprane؟",
      reply: "يحتوي دليل أدوية قايِن على Doliprane.",
    },
    {
      language: "en",
      question: "شنو هو دواء Doliprane؟",
      reply: "دليل الأدوية ديال قايِن فيه Doliprane.",
    },
    {
      language: "en",
      question: "chno howa dwa dyal Doliprane",
      reply: "دليل الأدوية ديال قايِن فيه Doliprane.",
    },
  ];

  for (const { language, question, reply } of cases) {
    let ollamaCalls = 0;
    let backendCalls = 0;
    const post = loadAssistantRoute(
      async (url) => {
        backendCalls += 1;
        assert.match(String(url), /pharmacies\/assistant-search/);
        return Response.json({
          medications: [{
            id: 536,
            name: "Doliprane",
            active_substance: "Paracetamol",
            match_score: 100,
          }],
          pharmacies: [],
        });
      },
      async (_url, options) => {
        ollamaCalls += 1;
        if (ollamaCalls === 1) {
          return Response.json({
            message: {
              role: "assistant",
              content: "",
              tool_calls: [{
                function: { name: "search_medications", arguments: { query: question } },
              }],
            },
          });
        }
        assert.ok(JSON.parse(options.body).messages.some(({ role }) => role === "tool"));
        return Response.json({ message: { role: "assistant", content: reply } });
      },
    );
    const response = await post(assistantRequest({
      language,
      messages: [{ role: "user", content: question }],
    }));
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.source, "database");
    assert.equal(result.aiAvailable, true);
    assert.equal(ollamaCalls, 2);
    assert.equal(backendCalls, 1);
    assert.equal(result.reply, reply);
  }
});

test("medication availability phrasings search the catalog with a separate city filter", async () => {
  for (const [question, expectedCity] of [
    ["Is Doliprane available in Meknes?", "Meknes"],
    ["Which pharmacies have Doliprane in Meknes?", "Meknes"],
    ["Do you have Doliprane?", null],
  ]) {
    let queriedURL;
    const post = loadAssistantRoute(async (url) => {
      queriedURL = new URL(String(url));
      return Response.json({
        medications: [
          { id: 536, name: "Doliprane", active_substance: "Paracetamol", match_score: 100 },
          { id: 535, name: "Doliprane", active_substance: "Paracetamol", match_score: 100 },
        ],
        pharmacies: [
          {
            id: 12, name: "Pharmacie Al Amal", address: "12 Rue Exemple", city: "Meknes",
            availability_status: "available", quantity: 3,
          },
          {
            id: 13, name: "Pharmacie du Centre", city: "Meknes",
            availability_status: "unavailable",
          },
          {
            id: 14, name: "Pharmacie Nour", city: "Meknes",
            availability_status: "unknown",
          },
        ],
      });
    });
    const response = await post(assistantRequest({
      language: "en",
      messages: [{ role: "user", content: question }],
    }));
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.source, "database-fallback");
    assert.match(queriedURL.searchParams.get("q"), /Doliprane/i);
    assert.equal(queriedURL.searchParams.get("city"), expectedCity);
    assert.match(result.reply, /stock records list Doliprane/);
    assert.match(result.reply, /Pharmacie Al Amal/);
    assert.match(result.reply, /out of stock/);
    assert.match(result.reply, /Pharmacie du Centre/);
    assert.match(result.reply, /stock information is missing/i);
    assert.match(result.reply, /Pharmacie Nour/);
    assert.doesNotMatch(result.reply, /unverified pharmacy/i);
  }
});

test("a medication reference follow-up reuses the immediately preceding named medicine", async () => {
  let queriedURL;
  const post = loadAssistantRoute(async (url) => {
    queriedURL = new URL(String(url));
    return Response.json({
      medications: [{ id: 536, name: "Doliprane", active_substance: "Paracetamol", match_score: 100 }],
      pharmacies: [{
        id: 12, name: "Pharmacie Al Amal", city: "Meknes", availability_status: "available",
      }],
    });
  });
  const response = await post(assistantRequest({
    language: "en",
    messages: [
      { role: "user", content: "Do you have Doliprane in Meknes?" },
      { role: "assistant", content: "I can check the pharmacy records." },
      { role: "user", content: "Where can I find this medication?" },
    ],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(queriedURL.searchParams.get("city"), "Meknes");
  assert.match(queriedURL.searchParams.get("q"), /Doliprane/i);
  assert.match(result.reply, /Pharmacie Al Amal/);
});

test("an unresolved medication reference asks for the name without searching or guessing", async () => {
  const post = loadAssistantRoute(
    async () => assert.fail("An unidentified medication must not trigger a database search"),
    async () => assert.fail("An unidentified medication must be clarified without model guessing"),
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Where can I find this medication?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "clarification");
  assert.match(result.reply, /Which medication do you mean/i);
});

test("low-confidence medication matches do not produce unrelated pharmacy suggestions", async () => {
  const post = loadAssistantRoute(async (url) => {
    const searchURL = new URL(String(url));
    assert.equal(searchURL.searchParams.get("city"), "Meknes");
    return Response.json({
      medications: [{ id: 6339, name: "Atacand", match_score: 1 }],
      pharmacies: [{
        id: 12, name: "Pharmacie Atacand", city: "Meknes", availability_status: "available",
      }],
    });
  });
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Is Zoliprane available in Meknes?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.match(result.reply, /Which medication did you mean/i);
  assert.doesNotMatch(result.reply, /Atacand|Pharmacie Atacand/);
});

test("general English medication availability questions list the catalog without translation", async () => {
  const post = loadAssistantRoute(async (url) => {
    assert.doesNotMatch(String(url), /translate/);
    assert.match(String(url), /meds\/all\?limit=8&offset=0/);
    return Response.json([
      { speciality: "Doliprane", dosage: "1000 mg", form: "tablet" },
      { speciality: "Efferalgan", dosage: "500 mg", form: "tablet" },
    ]);
  });
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "What medication are available?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-fallback");
  assert.match(result.reply, /Doliprane 1000 mg tablet/);
  assert.match(result.reply, /Efferalgan 500 mg tablet/);
  assert.match(result.reply, /doesn't confirm current pharmacy stock/);
});

test("generic medication availability explanations do not query the medication database", async () => {
  let ollamaCalls = 0;
  const post = loadAssistantRoute(
    async () => assert.fail("A general availability explanation must not query the database"),
    async (_url, options) => {
      ollamaCalls += 1;
      const requestBody = JSON.parse(options.body);
      assert.equal(requestBody.tools, undefined);
      assert.match(requestBody.messages[0].content, /use only that guidance/i);
      return Response.json({
        message: { role: "assistant", content: "Provide the medicine name to check reported stock." },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "How can I check medication availability?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "llm");
  assert.equal(ollamaCalls, 1);
});

test("combined pharmacy searches strip explanation text and do not request medication lookups", async () => {
  const question = "Find pharmacies in Meknes and explain how I can check medication availability.";
  let backendQuery;
  let backendCity;
  let ollamaCalls = 0;
  let offeredTools;
  const post = loadAssistantRoute(
    async (url) => {
      const searchURL = new URL(String(url));
      backendQuery = searchURL.searchParams.get("q");
      backendCity = searchURL.searchParams.get("city");
      return Response.json({
        medications: [{ id: 6339, name: "Atacand", match_score: 40 }],
        pharmacies: [{ id: 12, name: "Pharmacie Centrale", city: "Meknes" }],
      });
    },
    async (_url, options) => {
      ollamaCalls += 1;
      const requestBody = JSON.parse(options.body);
      if (ollamaCalls === 1) {
        offeredTools = requestBody.tools.map(({ function: tool }) => tool.name);
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: {
                name: "search_pharmacies",
                arguments: { query: question },
              },
            }],
          },
        });
      }

      assert.ok(requestBody.messages.some(({ role }) => role === "tool"));
      return Response.json({
        message: { role: "assistant", content: "The invented Meknes Pharmacy is open today." },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: question }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.deepEqual(result.toolsUsed, ["search_pharmacies"]);
  assert.equal(backendQuery, "Find pharmacies");
  assert.equal(backendCity, "Meknes");
  assert.doesNotMatch(offeredTools.join(","), /search_medications|check_stock|list_medication_catalog/);
  assert.match(result.reply, /Pharmacie Centrale/);
  assert.match(result.reply, /provide the specific medication name/i);
  assert.doesNotMatch(result.reply, /Atacand|invented Meknes Pharmacy/);
  assert.equal(ollamaCalls, 2);
});

test("combined pharmacy fallback strips explanation text and ignores fuzzy medication matches", async () => {
  const question = "Find pharmacies in Meknes and explain how I can check medication availability.";
  let backendQuery;
  let backendCity;
  const post = loadAssistantRoute(async (url) => {
    const searchURL = new URL(String(url));
    backendQuery = searchURL.searchParams.get("q");
    backendCity = searchURL.searchParams.get("city");
    return Response.json({
      medications: [{ id: 6339, name: "Atacand", match_score: 40 }],
      pharmacies: [{ id: 12, name: "Pharmacie Centrale", city: "Meknes" }],
    });
  });
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: question }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-fallback");
  assert.equal(backendQuery, "Find pharmacies");
  assert.equal(backendCity, "Meknes");
  assert.match(result.reply, /Pharmacie Centrale/);
  assert.match(result.reply, /provide the specific medication name/i);
  assert.doesNotMatch(result.reply, /Atacand/);
});

test("medication questions scoped to a city search pharmacy data instead of listing the catalog", async () => {
  const post = loadAssistantRoute(async (url) => {
    assert.match(String(url), /pharmacies\/assistant-search/);
    const searchURL = new URL(String(url));
    assert.equal(searchURL.searchParams.get("q"), "What medications are available");
    assert.equal(searchURL.searchParams.get("city"), "Rabat");
    return Response.json({
      medications: [{ id: 8, name: "Doliprane 1000 mg", match_score: 1 }],
      pharmacies: [],
    });
  });
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "What medications are available in Rabat?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.match(result.reply, /Doliprane 1000 mg/);
  assert.match(result.reply, /no confirmed pharmacy stock record/);
});

test("English nearby pharmacy searches use the database without translation", async () => {
  let queriedURL;
  const post = loadAssistantRoute(async (url) => {
    queriedURL = new URL(String(url));
    assert.doesNotMatch(String(url), /translate/);
    return Response.json({
      medications: [],
      pharmacies: [{ id: 12, name: "Central Pharmacy", city: "Rabat", distance_km: 1.2 }],
    });
  });
  const response = await post(assistantRequest({
    language: "en",
    location: { latitude: 34.02, longitude: -6.84 },
    messages: [{ role: "user", content: "What pharmacies exist near me?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(queriedURL.searchParams.get("q"), "What pharmacies exist near me?");
  assert.match(result.reply, /Central Pharmacy/);
  assert.match(result.reply, /1\.2 km away/);
});

test("misspelled English near-me pharmacy questions still use the database fallback", async () => {
  let queriedURL;
  const post = loadAssistantRoute(async (url) => {
    queriedURL = new URL(String(url));
    return Response.json({
      medications: [],
      pharmacies: [{ id: 12, name: "Central Pharmacy", city: "Rabat", distance_km: 1.2 }],
    });
  });
  const response = await post(assistantRequest({
    language: "en",
    location: { latitude: 34.02, longitude: -6.84 },
    messages: [{ role: "user", content: "what pharamcies are near me" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-fallback");
  assert.equal(queriedURL.searchParams.get("q"), "what pharmacies are near me");
  assert.equal(queriedURL.searchParams.get("lat"), "34.02");
  assert.match(result.reply, /Central Pharmacy/);
});

test("Arabic pharmacy questions receive localized database results", async () => {
  const post = loadAssistantRoute(async (url) => {
    if (String(url).endsWith("/translate")) {
      return Response.json({ translatedText: "Quelles pharmacies près de moi ?" });
    }
    return Response.json({
      medications: [],
      pharmacies: [{
        id: 12, name: "Pharmacie Centrale", address: "12 Rue Exemple", city: "Rabat",
        phone: "0537000000", distance_km: 1.2,
      }],
    });
  });
  const response = await post(assistantRequest({
    language: "ar",
    location: { latitude: 34.02, longitude: -6.84 },
    messages: [{ role: "user", content: "ما هي الصيدليات القريبة مني؟" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.match(result.reply, /الصيدليات المسجلة في قايِن بالقرب من موقعك/);
  assert.match(result.reply, /Pharmacie Centrale/);
  assert.match(result.reply, /على بُعد 1\.2 كم/);
});

test("invalid user coordinates are rejected", async () => {
  const post = loadAssistantRoute(async () => assert.fail("Invalid coordinates must not query services"));
  const response = await post(assistantRequest({
    language: "fr",
    location: { latitude: 100, longitude: -6.84 },
    messages: [{ role: "user", content: "Pharmacies près de moi" }],
  }));
  assert.equal(response.status, 400);
});

test("Ollama receives conversation history and answers without calling a translation service", async () => {
  let ollamaRequest;
  const post = loadAssistantRoute(
    async () => assert.fail("A general response must not call the Go API"),
    async (url, options) => {
      ollamaRequest = { url: String(url), body: JSON.parse(options.body) };
      return Response.json({ message: { role: "assistant", content: "Bonjour, comment puis-je vous aider ?" } });
    },
    { OLLAMA_URL: "https://ollama.com/api", OLLAMA_MODEL: "qwen3:1.7b" },
  );
  const response = await post(assistantRequest({
    language: "fr",
    messages: [
      { role: "user", content: "Bonjour" },
      { role: "assistant", content: "Bonjour !" },
      { role: "user", content: "Et pour les pharmacies ?" },
    ],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "llm");
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaRequest.url, "http://localhost:11434/api/chat");
  assert.equal(ollamaRequest.body.model, "qwen3:1.7b");
  assert.deepEqual(ollamaRequest.body.messages.slice(1).map(({ role }) => role), ["user", "assistant", "user"]);
});

test("Ollama is instructed to answer in the detected message language, not the UI language", async () => {
  for (const { uiLanguage, question, expectedLanguage } of [
    { uiLanguage: "fr", question: "Hello, can you help?", expectedLanguage: "English" },
    { uiLanguage: "en", question: "Bonjour, comment ça va ?", expectedLanguage: "French" },
    { uiLanguage: "en", question: "wach t9dar t3awni?", expectedLanguage: "Moroccan Darija" },
  ]) {
    let systemPrompt = "";
    const post = loadAssistantRoute(
      async () => assert.fail("General conversation must not call the database"),
      async (_url, options) => {
        systemPrompt = JSON.parse(options.body).messages[0].content;
        return Response.json({ message: { role: "assistant", content: "Test response." } });
      },
    );
    const response = await post(assistantRequest({
      language: uiLanguage,
      messages: [{ role: "user", content: question }],
    }));

    assert.equal(response.status, 200);
    assert.match(systemPrompt, new RegExp(`detected language .*${expectedLanguage}`));
  }
});

test("standalone greetings do not carry unrelated pharmacy-search history into Ollama", async () => {
  let ollamaRequest;
  const post = loadAssistantRoute(
    async () => assert.fail("A greeting must not call the database"),
    async (_url, options) => {
      ollamaRequest = JSON.parse(options.body);
      return Response.json({ message: { role: "assistant", content: "Bonjour !" } });
    },
  );
  const response = await post(assistantRequest({
    language: "fr",
    messages: [
      { role: "user", content: "Quelles pharmacies sont à Rabat ?" },
      { role: "assistant", content: "Je vérifie." },
      { role: "user", content: "Bonjour" },
    ],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.reply, "Bonjour !");
  assert.deepEqual(ollamaRequest.messages.slice(1).map(({ content }) => content), ["Bonjour"]);
});

test("stock answers are formatted from database results rather than model-generated pharmacy claims", async () => {
  let ollamaCalls = 0;
  const post = loadAssistantRoute(
    async (url) => {
      assert.match(String(url), /pharmacies\/assistant-search/);
      const searchURL = new URL(String(url));
      assert.equal(searchURL.searchParams.get("q"), "Where can I find Doliprane");
      assert.equal(searchURL.searchParams.get("city"), "Rabat");
      return Response.json({
        medications: [{ id: 8, name: "Doliprane 1000 mg", match_score: 100 }],
        pharmacies: [{
          id: 12, name: "Pharmacie Centrale", address: "12 Rue Exemple", city: "Rabat",
          phone: "0537000000", availability_status: "unknown",
        }],
      });
    },
    async (_url, options) => {
      ollamaCalls += 1;
      const requestBody = JSON.parse(options.body);
      if (ollamaCalls === 1) {
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: {
                name: "check_stock",
                arguments: { query: "Where can I find Doliprane in Rabat?" },
              },
            }],
          },
        });
      }
      assert.ok(requestBody.messages.some(({ role }) => role === "tool"));
      return Response.json({
        message: {
          role: "assistant",
          content: "Doliprane is in stock at Pharmacie Centrale, 99 Rue Fake for 20 MAD.",
        },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Where can I find Doliprane in Rabat?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.deepEqual(result.toolsUsed, ["check_stock"]);
  assert.match(result.reply, /stock information is missing/i);
  assert.doesNotMatch(result.reply, /Fake Pharmacy|99 Rue Fake|20 MAD|in stock/i);
  assert.equal(ollamaCalls, 2);
});

test("orchestration keeps general conversation in Ollama without querying the database", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  const post = loadAssistantRoute(
    async () => {
      backendCalls += 1;
      assert.fail("A greeting must not query Qayen's database");
    },
    async () => {
      ollamaCalls += 1;
      return Response.json({ message: { role: "assistant", content: "Hello! I can help with Qayen." } });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Hello, what can you help me with?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "llm");
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaCalls, 1);
  assert.equal(backendCalls, 0);
  assert.match(result.reply, /Hello/);
});

test("orchestration asks Qwen to formulate pharmacy search results grounded in the database", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  let toolData;
  const post = loadAssistantRoute(
    async (url) => {
      backendCalls += 1;
      const searchURL = new URL(String(url));
      assert.match(searchURL.pathname, /pharmacies\/assistant-search$/);
      assert.equal(searchURL.searchParams.get("city"), "Meknes");
      const result = {
        medications: [],
        pharmacies: [{ id: 12, name: "Pharmacie Centrale", city: "Meknes", availability_status: "unknown" }],
      };
      toolData = result;
      return Response.json(result);
    },
    async (_url, options) => {
      ollamaCalls += 1;
      if (ollamaCalls === 1) {
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: {
                name: "search_pharmacies",
                arguments: { query: "Find pharmacies in Meknes" },
              },
            }],
          },
        });
      }
      const messages = JSON.parse(options.body).messages;
      assert.ok(messages.some(({ role, content }) => role === "tool" && content.includes("Pharmacie Centrale")));
      return Response.json({
        message: { role: "assistant", content: "The database lists Pharmacie Centrale in Meknes." },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Find pharmacies in Meknes." }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaCalls, 2);
  assert.equal(backendCalls, 1);
  assert.deepEqual(toolData.pharmacies.map(({ name }) => name), ["Pharmacie Centrale"]);
  assert.match(result.reply, /Pharmacie Centrale/);
  assert.doesNotMatch(result.reply, /invented|Fake Pharmacy/);
});

test("the database fallback still passes verified results to Qwen when it omits a required tool call", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  const post = loadAssistantRoute(
    async (url) => {
      backendCalls += 1;
      assert.equal(new URL(String(url)).searchParams.get("city"), "Meknes");
      return Response.json({
        medications: [],
        pharmacies: [{ id: 12, name: "Pharmacie Centrale", city: "Meknes", availability_status: "unknown" }],
      });
    },
    async (_url, options) => {
      ollamaCalls += 1;
      const body = JSON.parse(options.body);
      if (ollamaCalls === 1) {
        return Response.json({
          message: { role: "assistant", content: "I can help with that." },
        });
      }
      assert.equal(body.tools, undefined);
      assert.match(body.messages[1].content, /Pharmacie Centrale/);
      return Response.json({
        message: { role: "assistant", content: "Pharmacie Centrale is listed in Meknes." },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Find pharmacies in Meknes" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaCalls, 2);
  assert.equal(backendCalls, 1);
  assert.deepEqual(result.toolsUsed, ["search_pharmacies"]);
  assert.match(result.reply, /Pharmacie Centrale/);
});

test("availability guidance uses Qwen without searching for an unspecified medication", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  let offeredTools;
  const post = loadAssistantRoute(
    async () => {
      backendCalls += 1;
      assert.fail("No medication or pharmacy was specified");
    },
    async (_url, options) => {
      ollamaCalls += 1;
      const body = JSON.parse(options.body);
      offeredTools = (body.tools ?? []).map(({ function: tool }) => tool.name);
      return Response.json({
        message: { role: "assistant", content: "Give me a medicine name and city to check reported stock." },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Explain how I can check medication availability." }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "llm");
  assert.equal(ollamaCalls, 1);
  assert.equal(result.reply, "To check reported availability, provide the specific medication name; results are based on pharmacy stock records.");
  assert.equal(backendCalls, 0);
  assert.doesNotMatch(offeredTools.join(","), /search_medications|check_stock|list_medication_catalog/);
  assert.doesNotMatch(result.reply, /city|latest stock|specific pharmacies/i);
});

test("a named medication lookup is tool-routed and the model writes the final response", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  const post = loadAssistantRoute(
    async (url) => {
      backendCalls += 1;
      assert.match(String(url), /pharmacies\/assistant-search/);
      return Response.json({
        medications: [{ id: 536, name: "Doliprane", active_substance: "Paracetamol", match_score: 100 }],
        pharmacies: [],
      });
    },
    async (_url, options) => {
      ollamaCalls += 1;
      if (ollamaCalls === 1) {
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: { name: "search_medications", arguments: { query: "Find Doliprane" } },
            }],
          },
        });
      }
      return Response.json({
        message: { role: "assistant", content: "Qayen's catalog includes Doliprane; this does not confirm pharmacy stock." },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Find Doliprane" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaCalls, 2);
  assert.equal(backendCalls, 1);
  assert.deepEqual(result.medications, [{ id: 536, name: "Doliprane" }]);
  assert.match(result.reply, /Qayen's catalog includes Doliprane/);
});

test("stock checking returns Qwen's answer only when it matches reported database stock", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  let databaseStock;
  const post = loadAssistantRoute(
    async (url) => {
      backendCalls += 1;
      const searchURL = new URL(String(url));
      assert.match(searchURL.pathname, /pharmacies\/assistant-search$/);
      databaseStock = {
        medications: [{ id: 536, name: "Doliprane", match_score: 100 }],
        pharmacies: [{
          id: 12, name: "Pharmacie Centrale", city: "Meknes", availability_status: "available", quantity: 3,
        }],
      };
      return Response.json(databaseStock);
    },
    async (_url, options) => {
      ollamaCalls += 1;
      if (ollamaCalls === 1) {
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: { name: "check_stock", arguments: { query: "Check Doliprane availability" } },
            }],
          },
        });
      }
      return Response.json({
        message: {
          role: "assistant",
          content: "Qayen records Doliprane as available at Pharmacie Centrale in Meknes.",
        },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Check Doliprane availability" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaCalls, 2);
  assert.equal(backendCalls, 1);
  assert.equal(databaseStock.pharmacies[0].availability_status, "available");
  assert.match(result.reply, /available at Pharmacie Centrale/);
});

test("a combined pharmacy search and availability explanation reaches Qwen with verified data", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  let finalPrompt;
  const post = loadAssistantRoute(
    async (url) => {
      backendCalls += 1;
      const searchURL = new URL(String(url));
      assert.equal(searchURL.searchParams.get("city"), "Meknes");
      return Response.json({
        medications: [],
        pharmacies: [{ id: 12, name: "Pharmacie Centrale", city: "Meknes", availability_status: "unknown" }],
      });
    },
    async (_url, options) => {
      ollamaCalls += 1;
      const body = JSON.parse(options.body);
      if (ollamaCalls === 1) {
        assert.match(body.messages[0].content, /Verified general availability guidance/);
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: {
                name: "search_pharmacies",
                arguments: {
                  query: "Find pharmacies in Meknes and explain how I can check medication availability.",
                },
              },
            }],
          },
        });
      }
      finalPrompt = body.messages;
      return Response.json({
        message: {
          role: "assistant",
          content: "The database lists Pharmacie Centrale in Meknes. To check reported availability, provide the specific medication name.",
        },
      });
    },
  );
  const question = "Find pharmacies in Meknes and explain how I can check medication availability.";
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: question }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaCalls, 2);
  assert.equal(backendCalls, 1);
  assert.ok(finalPrompt.some(({ role, content }) => role === "tool" && content.includes("Pharmacie Centrale")));
  assert.match(result.reply, /Pharmacie Centrale/);
  assert.match(result.reply, /provide the specific medication name/);
  assert.doesNotMatch(result.reply, /Atacand|Fake Pharmacy/);
});

test("a contextual pharmacy follow-up reuses the earlier medicine and preserves verified stock", async () => {
  let backendQuery;
  let backendCity;
  let ollamaCalls = 0;
  const post = loadAssistantRoute(
    async (url) => {
      const searchURL = new URL(String(url));
      backendQuery = searchURL.searchParams.get("q");
      backendCity = searchURL.searchParams.get("city");
      return Response.json({
        medications: [{ id: 536, name: "Doliprane", match_score: 100 }],
        pharmacies: [{ id: 12, name: "Pharmacie Centrale", city: "Meknes", availability_status: "available" }],
      });
    },
    async (_url, options) => {
      ollamaCalls += 1;
      if (ollamaCalls === 1) {
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: {
                name: "check_stock",
                arguments: { query: "Is Doliprane available in Meknes? Which of those pharmacies has it?" },
              },
            }],
          },
        });
      }
      return Response.json({
        message: { role: "assistant", content: "Doliprane is recorded as available at Pharmacie Centrale in Meknes." },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [
      { role: "user", content: "Is Doliprane available in Meknes?" },
      { role: "assistant", content: "I found pharmacies." },
      { role: "user", content: "Which of those pharmacies has it?" },
    ],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database");
  assert.equal(ollamaCalls, 2);
  assert.match(backendQuery, /Doliprane/i);
  assert.equal(backendCity, "Meknes");
  assert.match(result.reply, /Pharmacie Centrale/);
});

test("Ollama failure retains a grounded database-only pharmacy answer", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  const post = loadAssistantRoute(
    async (url) => {
      backendCalls += 1;
      assert.equal(new URL(String(url)).searchParams.get("city"), "Meknes");
      return Response.json({
        medications: [],
        pharmacies: [{ id: 12, name: "Pharmacie Centrale", city: "Meknes", availability_status: "unknown" }],
      });
    },
    async () => {
      ollamaCalls += 1;
      throw new Error("Ollama is unavailable");
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Find pharmacies in Meknes" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-fallback");
  assert.equal(result.aiAvailable, false);
  assert.equal(ollamaCalls, 1);
  assert.equal(backendCalls, 1);
  assert.match(result.reply, /Pharmacie Centrale/);
  assert.doesNotMatch(result.reply, /Fake Pharmacy/);
});

test("database failure does not fabricate results and still gives safe general guidance", async () => {
  let ollamaCalls = 0;
  let backendCalls = 0;
  const post = loadAssistantRoute(
    async () => {
      backendCalls += 1;
      throw new Error("PostgreSQL is unavailable");
    },
    async (_url, options) => {
      ollamaCalls += 1;
      const body = JSON.parse(options.body);
      if (body.tools.length === 0) {
        return Response.json({
          message: {
            role: "assistant",
            content: "To check availability, provide the specific medication name and city.",
          },
        });
      }
      assert.ok(body.tools.some(({ function: tool }) => tool.name === "search_pharmacies"));
      return Response.json({
        message: {
          role: "assistant",
          content: "",
          tool_calls: [{
            function: {
              name: "search_pharmacies",
              arguments: { query: "Find pharmacies in Meknes and explain how I can check medication availability." },
            },
          }],
        },
      });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{
      role: "user",
      content: "Find pharmacies in Meknes and explain how I can check medication availability.",
    }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-unavailable");
  assert.equal(result.databaseAvailable, false);
  assert.equal(result.aiAvailable, true);
  assert.equal(ollamaCalls, 2);
  assert.equal(backendCalls, 1);
  assert.match(result.reply, /can't verify live pharmacy or medication results/i);
  assert.match(result.reply, /provide the specific medication name/i);
  assert.doesNotMatch(result.reply, /Pharmacie Centrale|Fake Pharmacy|in stock at/);
});

test("cloud model names are rejected and never sent to Ollama", async () => {
  const post = loadAssistantRoute(
    async () => assert.fail("General conversation must not call the Go API"),
    async () => assert.fail("Cloud model configuration must not contact any Ollama endpoint"),
    { OLLAMA_MODEL: "gemma4:cloud" },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Can you help me?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 503);
  assert.match(result.error, /AI assistant is unavailable/i);
});

test("Ollama connection, timeout, inference, and invalid-response failures are logged separately", async () => {
  const failures = [
    {
      kind: "connection",
      fetch: async () => { throw new Error("User prompt sentinel: connection refused"); },
    },
    {
      kind: "timeout",
      fetch: async () => {
        const error = new Error("User prompt sentinel: timeout");
        error.name = "TimeoutError";
        throw error;
      },
    },
    {
      kind: "inference",
      fetch: async () => Response.json({ error: "model inference failed" }, { status: 500 }),
    },
    {
      kind: "invalid_response",
      fetch: async () => new Response("not valid JSON"),
    },
  ];

  for (const failure of failures) {
    const logs = [];
    const logger = {
      warn: (...args) => logs.push(args),
      error: (...args) => logs.push(args),
    };
    const post = loadAssistantRoute(
      async () => assert.fail("General conversation must not call the Go API"),
      failure.fetch,
      {},
      logger,
    );
    const response = await post(assistantRequest({
      language: "en",
      messages: [{ role: "user", content: "User prompt sentinel: can you help?" }],
    }));
    const result = await response.json();
    const logged = JSON.stringify(logs);

    assert.equal(response.status, 503);
    assert.match(result.error, /AI assistant is unavailable/i);
    assert.match(logged, new RegExp(`"kind":"${failure.kind}"`));
    assert.doesNotMatch(logged, /User prompt sentinel/);
  }
});

test("an Ollama timeout preserves database pharmacy fallback", async () => {
  const logs = [];
  const logger = {
    warn: (...args) => logs.push(args),
    error: (...args) => logs.push(args),
  };
  const timeout = new Error("request timed out");
  timeout.name = "TimeoutError";
  const post = loadAssistantRoute(
    async (url) => {
      const searchURL = new URL(String(url));
      assert.equal(searchURL.searchParams.get("city"), "Meknes");
      return Response.json({
        medications: [],
        pharmacies: [{ id: 12, name: "Pharmacie Al Amal", city: "Meknes" }],
      });
    },
    async () => { throw timeout; },
    {},
    logger,
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Find pharmacies in Meknes" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-fallback");
  assert.equal(result.aiAvailable, false);
  assert.match(result.reply, /Pharmacie Al Amal/);
  assert.match(JSON.stringify(logs), /"kind":"timeout"/);
});

test("a Go API timeout is reported as a database failure, not an AI outage", async () => {
  const logs = [];
  const logger = {
    warn: (...args) => logs.push(args),
    error: (...args) => logs.push(args),
  };
  const databaseTimeout = new Error("database request timed out");
  databaseTimeout.name = "TimeoutError";
  const post = loadAssistantRoute(
    async () => { throw databaseTimeout; },
    async () => { throw new Error("Ollama connection refused"); },
    {},
    logger,
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Find pharmacies in Meknes" }],
  }));
  const result = await response.json();
  const logged = JSON.stringify(logs);

  assert.equal(response.status, 502);
  assert.match(result.error, /couldn't access Qayen's pharmacy database/i);
  assert.doesNotMatch(result.error, /AI assistant is unavailable/i);
  assert.match(logged, /"service":"ollama","kind":"connection"/);
  assert.match(logged, /"service":"database_fallback","kind":"timeout"/);
  assert.doesNotMatch(logged, /Find pharmacies in Meknes/);
});

test("an Ollama connection failure preserves medication catalogue search", async () => {
  const post = loadAssistantRoute(
    async (url) => {
      const searchURL = new URL(String(url));
      assert.match(searchURL.pathname, /pharmacies\/assistant-search$/);
      assert.match(searchURL.searchParams.get("q"), /Doliprane/i);
      return Response.json({
        medications: [{
          id: 536, name: "Doliprane", active_substance: "Paracetamol", match_score: 100,
        }],
        pharmacies: [],
      });
    },
    async () => { throw new Error("connection refused"); },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "What is Doliprane?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-fallback");
  assert.equal(result.aiAvailable, false);
  assert.match(result.reply, /medication catalog includes Doliprane/i);
  assert.match(result.reply, /does not confirm pharmacy stock/i);
});

test("a Go API failure does not block a general Ollama response", async () => {
  let ollamaCalls = 0;
  const post = loadAssistantRoute(
    async () => { throw new Error("Go API is unavailable"); },
    async () => {
      ollamaCalls += 1;
      return Response.json({ message: { role: "assistant", content: "Hello! I can help with general questions." } });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Hello, what can you help me with?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "llm");
  assert.match(result.reply, /general questions/);
  assert.equal(ollamaCalls, 1);
});

test("unexpected tool execution failures are logged as tool errors without exposing details", async () => {
  const logs = [];
  const logger = {
    warn: (...args) => logs.push(args),
    error: (...args) => logs.push(args),
  };
  let ollamaCalls = 0;
  const post = loadAssistantRoute(
    async () => assert.fail("Invalid API configuration must fail before making a request"),
    async () => {
      ollamaCalls += 1;
      return Response.json({
        message: {
          role: "assistant",
          content: "",
          tool_calls: [{
            function: { name: "search_pharmacies", arguments: { query: "Find pharmacies in Rabat" } },
          }],
        },
      });
    },
    { QAYEN_API_URL: "://invalid" },
    logger,
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Find pharmacies in Rabat" }],
  }));
  const result = await response.json();
  const logged = JSON.stringify(logs);

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-unavailable");
  assert.match(result.reply, /can't verify live pharmacy or medication results/i);
  assert.match(logged, /"service":"assistant_tool"/);
  assert.match(logged, /"kind":"tool_execution"/);
  assert.doesNotMatch(logged, /Find pharmacies in Rabat|invalid/);
  assert.equal(ollamaCalls, 1);
});

test("unavailable Ollama does not invoke LibreTranslate for non-database requests", async () => {
  let backendCalls = 0;
  const post = loadAssistantRoute(
    async () => {
      backendCalls += 1;
      return assert.fail("General conversation must not call database or translation services");
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Can you help me?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 503);
  assert.match(result.error, /AI assistant is unavailable/i);
  assert.equal(backendCalls, 0);
});

test("FAQ tool provides the existing trusted knowledge entries to Ollama", async () => {
  let ollamaCalls = 0;
  const post = loadAssistantRoute(
    async () => assert.fail("FAQ retrieval must use the existing knowledge file"),
    async (_url, options) => {
      ollamaCalls += 1;
      const requestBody = JSON.parse(options.body);
      if (ollamaCalls === 1) {
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: {
                name: "search_faq",
                arguments: { query: "What is Qayen's mission?" },
              },
            }],
          },
        });
      }
      const toolResult = requestBody.messages.find(({ role }) => role === "tool");
      const entries = JSON.parse(toolResult.content).entries;
      assert.equal(entries.length, 1);
      assert.equal(entries[0].id, "faq-2");
      assert.match(entries[0].answer, /plus simple, plus transparent et plus efficace/);
      return Response.json({ message: { role: "assistant", content: "Qayen makes healthcare simpler and more transparent." } });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{ role: "user", content: "Tell me what this platform offers." }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "faq");
  assert.deepEqual(result.toolsUsed, ["search_faq"]);
  assert.equal(ollamaCalls, 2);
});

test("FAQ retrieval matches English alerts to the concise French source entry", async () => {
  let ollamaCalls = 0;
  let systemPrompt;
  let userPrompt;
  let tools;
  const post = loadAssistantRoute(
    async () => assert.fail("FAQ retrieval must use the existing knowledge file"),
    async (_url, options) => {
      ollamaCalls += 1;
      const requestBody = JSON.parse(options.body);
      systemPrompt = requestBody.messages[0].content;
      userPrompt = requestBody.messages[requestBody.messages.length - 1].content;
      tools = requestBody.tools;
      return Response.json({ message: { role: "assistant", content: "The solution allows configurable alert thresholds." } });
    },
  );
  const response = await post(assistantRequest({
    language: "en",
    messages: [{
      role: "user",
      content: "Explain how medication alerts work in Qayen and what information I need to provide.",
    }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(ollamaCalls, 1);
  assert.deepEqual(tools.map(({ function: tool }) => tool.name), ["search_faq"]);
  const faqContext = userPrompt.match(/Verified FAQ source: (\[.*\])\nTranslate the source answer/);
  assert.ok(faqContext);
  const entries = JSON.parse(faqContext[1]);
  assert.equal(entries.length, 1);
  assert.match(entries[0].question, /seuils d'alerte/);
  assert.match(entries[0].answer, /chaque pharmacie/);
  assert.match(systemPrompt, /say it is not specified/);
  assert.match(result.reply, /does not specify what information you need to provide/i);
});

test("a failed pharmacy database lookup never lets Ollama invent pharmacy results", async () => {
  let ollamaCalls = 0;
  const logs = [];
  const logger = {
    warn: (...args) => logs.push(args),
    error: (...args) => logs.push(args),
  };
  const post = loadAssistantRoute(
    async () => {
      throw new Error("backend unavailable");
    },
    async (_url, options) => {
      ollamaCalls += 1;
      if (ollamaCalls === 1) {
        return Response.json({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [{
              function: {
                name: "search_pharmacies",
                arguments: { query: "Quelles pharmacies sont à Rabat ?" },
              },
            }],
          },
        });
      }

      assert.fail("A failed database lookup must not trigger an ungrounded second model response");
    },
    {},
    logger,
  );
  const response = await post(assistantRequest({
    language: "fr",
    messages: [{ role: "user", content: "Quelles pharmacies sont à Rabat ?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-unavailable");
  assert.equal(result.aiAvailable, true);
  assert.equal(result.databaseAvailable, false);
  assert.match(result.reply, /ne peux pas vérifier les pharmacies ou les médicaments en direct/i);
  assert.doesNotMatch(result.reply, /Pharmacie Centrale|Fake Pharmacy|Rabat/i);
  assert.equal(ollamaCalls, 1);
  assert.match(JSON.stringify(logs), /"service":"database","kind":"connection"/);
  assert.doesNotMatch(JSON.stringify(logs), /Quelles pharmacies sont à Rabat/);
});

test("a failed pharmacy fallback after an Ollama reply gives a safe unavailable message", async () => {
  let ollamaCalls = 0;
  const logs = [];
  const logger = {
    warn: (...args) => logs.push(args),
    error: (...args) => logs.push(args),
  };
  const post = loadAssistantRoute(
    async () => Response.json({ error: "service unavailable" }, { status: 503 }),
    async (_url, options) => {
      ollamaCalls += 1;
      if (ollamaCalls === 1) {
        return Response.json({ message: { role: "assistant", content: "Let me check the pharmacies in Rabat." } });
      }
      assert.fail("A failed database fallback must not trigger another model response");
    },
    {},
    logger,
  );
  const response = await post(assistantRequest({
    language: "fr",
    messages: [{ role: "user", content: "Quelles pharmacies sont à Rabat ?" }],
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "database-unavailable");
  assert.equal(result.aiAvailable, true);
  assert.equal(result.databaseAvailable, false);
  assert.match(result.reply, /ne peux pas vérifier les pharmacies ou les médicaments en direct/i);
  assert.match(JSON.stringify(logs), /"service":"database","kind":"http","status":503/);
  assert.equal(ollamaCalls, 1);
});
