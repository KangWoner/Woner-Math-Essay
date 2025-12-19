
import { DocumentServiceClient } from '@google-cloud/discoveryengine';
import dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

// Auto-detect credentials
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const defaultPath = 'C:\\Users\\Hansung\\AppData\\Roaming\\gcloud\\application_default_credentials.json';
    if (fs.existsSync(defaultPath)) {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = defaultPath;
    }
}

const PROJECT_ID = 'gen-lang-client-0999810289';
const LOCATION = 'global';
const COLLECTION = 'default_collection';
const ENGINE_ID = 'university-search-app_1765869707310';

async function listDocuments() {
    const client = new DocumentServiceClient({ fallback: 'rest' });

    // Construct the parent resource path
    // For Search Engines, documents are usually under a "branch".
    // const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}/engines/${ENGINE_ID}/branches/default_branch`;
    const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}/dataStores/university-textbooks/branches/default_branch`;

    console.log(`Checking Index at: ${parent}`);

    try {
        const [documents] = await client.listDocuments({ parent, pageSize: 10 });
        console.log(`\n📚 Total Documents Found in Page: ${documents.length}`);

        if (documents.length === 0) {
            console.log("⚠️ The index appears to be empty.");
        }

        documents.forEach(doc => {
            console.log(`- ID: ${doc.id}`);
            console.log(`  Title: ${doc.jsonData ? JSON.parse(doc.jsonData).title : 'No Title'}`);
            console.log(`  URI: ${doc.content ? doc.content.uri : 'No URI'}`);
        });

    } catch (e) {
        console.error("❌ Error listing documents:", e.message);
        if (e.message.includes("PERMISSION_DENIED")) {
            console.log("\n💡 DIAGNOSIS: The System (Service Account) does not have permission to READ the index configuration. It can only SEARCH.");
        }
    }
}

listDocuments();
