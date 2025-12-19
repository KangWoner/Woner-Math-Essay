
import fetch from 'node-fetch';

async function testApi() {
    console.log("🚀 Testing API at http://localhost:3001/api/chat...");

    try {
        const response = await fetch('http://localhost:3001/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: "건국대 2025 수리논술 문제 설명해줘",
                university: "건국대",
                year: "2025"
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP Error: ${response.status}`);
        }

        const data = await response.json();
        console.log("✅ API Response Received!");
        console.log("---------------------------------------------------");
        console.log("Answer:", data.answer);
        console.log("---------------------------------------------------");

        if (data.results && data.results.length > 0) {
            console.log(`📚 Found ${data.results.length} search results from Vertex AI.`);
            console.log(`First Result Title: ${data.results[0].title}`);
        } else {
            console.log("⚠️ No search results found (Indexing might still be in progress, but connection is good).");
        }

    } catch (error) {
        console.error("❌ API Test Failed:", error.message);
    }
}

testApi();
