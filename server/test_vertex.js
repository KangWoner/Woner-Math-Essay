
import { SearchServiceClient } from '@google-cloud/discoveryengine';
import dotenv from 'dotenv';
dotenv.config();

// Hardcoded from index.js to ensure consistency
const PROJECT_ID = 'gen-lang-client-0999810289';
const ENGINE_ID = 'university-search-v2_1766050027379';
const LOCATION = 'global';
const COLLECTION = 'default_collection';

async function testSearch() {
    console.log("1. Initializing Client (REST)...");
    const client = new SearchServiceClient({ fallback: 'rest' });
    console.log("2. Client Initialized.");

    const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}/engines/${ENGINE_ID}`;

    const queries = [
        "건국대",
        "2025",
        "건국대 2025 건국대학교 수리논술 문제를 설명하면?"
    ];

    for (const q of queries) {
        console.log(`\n--- Testing Query: "${q}" ---`);
        const request = {
            servingConfig: `${parent}/servingConfigs/default_search`,
            query: q,
            pageSize: 1, // Just check existence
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

        try {
            const [response] = await client.search(request, { autoPaginate: false });
            const count = response.results ? response.results.length : 0;
            console.log(`Results found: ${count}`);
            if (count > 0) {
                console.log("Snippet:", response.results[0].document?.derivedStructData?.snippets?.[0]?.snippet?.substring(0, 100));
                if (response.summary) console.log("Summary:", response.summary.summaryText);
            }
        } catch (e) {
            console.error("Error:", e.message);
        }
    }
}

testSearch();
