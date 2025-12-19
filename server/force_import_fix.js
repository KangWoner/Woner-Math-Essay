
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
const DATA_STORE_ID = 'university-textbooks'; // NEW ID

async function forceImport() {
    const client = new DocumentServiceClient({ fallback: 'rest' });
    const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}/dataStores/${DATA_STORE_ID}/branches/default_branch`;
    // Import everything under textbook_data
    const BUCKET_URI = 'gs://ai-studio-bucket-567704342917-us-west1/textbook_data/**';

    console.log(`Targeting Parent: ${parent}`);
    console.log(`Importing from: ${BUCKET_URI}`);

    const request = {
        parent: parent,
        gcsSource: {
            inputUris: [BUCKET_URI],
            dataSchema: 'content' // Treating as unstructured content
        },
        reconciliationMode: 'INCREMENTAL'
    };

    try {
        const [operation] = await client.importDocuments(request);
        console.log("🚀 Import Operation Started:", operation.name);

        // Don't await full completion to save time, just trigger it.
        console.log("✅ Import Triggered!");
    } catch (e) {
        console.error("❌ Import Failed:", e.message);
    }
}

forceImport();
