
import { DataStoreServiceClient } from '@google-cloud/discoveryengine';
import dotenv from 'dotenv';

dotenv.config();

const PROJECT_ID = 'gen-lang-client-0999810289';
const LOCATION = 'global';
const COLLECTION = 'default_collection';
const DATA_STORE_ID = 'university-textbooks'; // Desired ID
const BUCKET_URI = 'gs://ai-studio-bucket-567704342917-us-west1/textbook_data'; // Root folder

async function createDataStore() {
    const client = new DataStoreServiceClient();

    const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}`;

    console.log(`Creating Data Store in: ${parent}`);

    const dataStore = {
        displayName: 'University Textbooks',
        industryVertical: 'GENERIC',
        solutionTypes: ['SOLUTION_TYPE_SEARCH'],
        contentConfig: 'CONTENT_REQUIRED',
    };

    const request = {
        parent,
        dataStoreId: DATA_STORE_ID,
        dataStore,
    };

    try {
        const [operation] = await client.createDataStore(request);
        console.log("🚀 Create Operation Started:", operation.name);
        const [response] = await operation.promise();
        console.log("✅ Data Store Created:", response.name);
    } catch (e) {
        console.error("❌ Creation Failed:", e.message);
    }
}

createDataStore();
