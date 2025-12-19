
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { SearchServiceClient } from '@google-cloud/discoveryengine';
import admin from 'firebase-admin';
import fs from 'fs'; // Import fs

dotenv.config();

// --- Auto-detect Google Cloud Credentials ---
// If GOOGLE_APPLICATION_CREDENTIALS is not set, checks the default gcloud location.
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  const defaultPath = 'C:\\Users\\Hansung\\AppData\\Roaming\\gcloud\\application_default_credentials.json';
  if (fs.existsSync(defaultPath)) {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = defaultPath;
    console.log(`✅ Auto-detected Google Cloud Credentials: ${defaultPath}`);
  } else {
    console.warn("⚠️ Google Cloud Credentials not found in environment or default path.");
  }
}
// --------------------------------------------

// Initialize Firebase Admin (Uses GOOGLE_APPLICATION_CREDENTIALS)
let db = null;
try {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault()
    });
  }
  db = admin.firestore();
  console.log("✅ Firebase Admin initialized.");
} catch (error) {
  console.warn("⚠️ Firebase Admin Init Warning:", error.message);
  // Continue without DB
}

const app = express();
const port = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Request Logger
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

const ENGINE_ID = process.env.ENGINE_ID || 'university-search-v2_1766050027379'; // Recovered from error log
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT_ID || 'gen-lang-client-0999810289';
const LOCATION = 'global';
const COLLECTION = 'default_collection';

console.log("=== Server Configuration ===");
console.log(`Project ID: ${PROJECT_ID}`);
console.log(`Engine ID:  ${ENGINE_ID}`);
console.log(`Credentials: ${process.env.GOOGLE_APPLICATION_CREDENTIALS || 'Not Set'}`);
console.log("============================");

let client = null;
try {
  // Initialize Vertex AI Client
  client = new SearchServiceClient({ fallback: 'rest' });
  console.log("✅ Vertex AI Client initialized successfully (REST mode).");
} catch (error) {
  console.error("❌ Failed to initialize Vertex AI Client. Check credentials.");
  console.error(error.message);
}

app.post('/api/chat', async (req, res) => {
  try {
    const { query, university, year } = req.body;

    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }

    if (!client) {
      return res.status(500).json({
        error: 'AI Server Not Configured',
        details: 'Google Cloud Credentials missing. Please run "gcloud auth application-default login" or set GOOGLE_APPLICATION_CREDENTIALS.'
      });
    }

    // 1. Fetch Metadata from Firestore (knowledge_base_logs)
    // We try to find the specific "Document Type" for this Uni+Year to make the search more precise.
    let docType = "";
    let externalUrl = "";

    try {
      if (db && university && year) {
        console.log(">> Starting Firestore Lookup...");
        const kbRef = db.collection('knowledge_base_logs');
        // Note: Firestore string/int matching. Assuming year is string based on request.
        const snapshot = await kbRef
          .where('university', '==', university)
          .where('year', '==', year) // Assuming DB stores year as string e.g. "2025" or "2025학년도"?? Let's try simple match first.
          .limit(1)
          .get(); // <--- Potentially hanging here
        console.log(">> Firestore Lookup Done.");

        if (!snapshot.empty) {
          const docData = snapshot.docs[0].data();
          docType = docData.docType || ""; // e.g., "선행학습 영향평가 보고서"
          externalUrl = docData.url || "";
          console.log(`[Metadata] Found: ${docType}, URL: ${externalUrl}`);
        }
      } else {
        console.log(">> Skipping Firestore (DB not init or params missing)");
      }
    } catch (dbError) {
      console.warn("Firestore lookup failed (non-fatal):", dbError.message);
    }

    // Use Engine path for Apps created in Agent Builder
    const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}/engines/${ENGINE_ID}`;

    // 2. Refined Query
    // Inject docType if found: "아주대 2025 선행학습 영향평가 보고서 [UserQuery]"
    // This forces Vertex AI to prioritize the correct document type.
    let enhancedQuery = query;
    let parts = [];
    if (university) parts.push(university);
    if (year) parts.push(year.replace('학년도', '')); // standard numeric
    if (docType) parts.push(docType);

    // Combine: "University Year DocType Query"
    enhancedQuery = `${parts.join(' ')} ${query}`;

    console.log(`Searching for: "${enhancedQuery}" in ${parent}`);

    const request = {
      servingConfig: `${parent}/servingConfigs/default_search`,
      query: enhancedQuery,
      pageSize: 5,
      queryExpansionSpec: { condition: 'AUTO' },
      spellCorrectionSpec: { mode: 'AUTO' },
      contentSearchSpec: {
        snippetSpec: { returnSnippet: true },
        summarySpec: {
          summaryResultCount: 5,
          includeCitations: true,
          ignoreAdversarialQuery: true,
          ignoreNonSummarySeekingQuery: true,
        },
      },
    };

    console.log(">> Starting Vertex AI Search...");

    // Add 15-second timeout to prevent undefined hanging
    // Fix AutopaginateTrueWarning: Pass { autoPaginate: false } in options (2nd argument)
    const searchPromise = client.search(request, { autoPaginate: false });

    // Timeout logic
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Vertex AI Timeout: Server could not connect to Google Cloud within 15s. (Missing Credentials?)")), 15000)
    );

    let [response] = await Promise.race([searchPromise, timeoutPromise]);

    console.log(">> Vertex AI Search Done.");
    console.log(">> Raw Response Results Count:", response.results ? response.results.length : 0);

    // --- Fallback Search Strategy ---
    // If no results found with "University + Year + Query", try just "Query" or "University + Query"
    if (!response.results || response.results.length === 0) {
      console.log(">> 0 Results found. Attempting Fallback Search (removing strict Year/DocType filters)...");

      // Fallback: Try searching with just University + Original Query (remove Year/DocType)
      const fallbackQuery = university ? `${university} ${query}` : query;
      console.log(`>> Fallback Searching for: "${fallbackQuery}"`);

      request.query = fallbackQuery;

      try {
        const fallbackSearchPromise = client.search(request, { autoPaginate: false });
        const [fallbackResponse] = await Promise.race([fallbackSearchPromise, timeoutPromise]);

        if (fallbackResponse.results && fallbackResponse.results.length > 0) {
          console.log(">> Fallback Search Success! Found results:", fallbackResponse.results.length);
          response = fallbackResponse; // Use these results
        } else {
          console.log(">> Fallback Search also returned 0 results.");
        }
      } catch (fallbackError) {
        console.warn(">> Fallback Search Failed:", fallbackError.message);
      }
    }
    // --------------------------------

    console.log(">> Final Response Summary:", response.summary ? "Exists" : "None");

    // Extract summary or fallback to snippets
    let summary = response.summary?.summaryText;

    if (!summary && response.results && response.results.length > 0) {
      console.log(">> No summary found. Falling back to snippets.");
      const topResult = response.results[0];
      const snippet = topResult.document?.derivedStructData?.snippets?.[0]?.snippet;
      const content = topResult.document?.derivedStructData?.extractive_answers?.[0]?.content;
      summary = content || snippet || "관련 문서를 찾았지만 요약할 수 없습니다.";
    }

    if (!summary) {
      summary = "관련 정보를 찾을 수 없습니다.";
    }

    // Map results to sources
    const sources = (response.results || []).map(result => {
      const data = result.document?.structData || result.document?.derivedStructData;
      return {
        title: data?.title || result.document?.id,
        link: data?.link || '',
        snippet: result.document?.derivedStructData?.snippets?.[0]?.snippet || ''
      };
    }) || [];

    // 4. Inject External URL from Firestore as a Source if not already present
    if (externalUrl) {
      // Check if already in sources
      const exists = sources.some(r => r.link === externalUrl);
      if (!exists) {
        sources.unshift({
          title: `[LINK] ${university} ${year} ${docType} (External)`,
          link: externalUrl,
          snippet: "Official Source Link from Firestore"
        });
      }
    }

    // Final Response
    res.json({
      answer: summary,
      sources: sources
    });

  } catch (error) {
    console.error('Search API Error:', error);
    res.status(500).json({
      error: 'Failed to process search request',
      details: error.message
    });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found', path: req.path });
});

app.listen(port, () => {
  console.log(`Proxy server running on port ${port}`);
});
