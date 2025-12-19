
import { EngineServiceClient } from '@google-cloud/discoveryengine';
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

async function detachDataStore() {
    const client = new EngineServiceClient({ fallback: 'rest' });

    // Resource name for the Engine
    const name = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}/engines/${ENGINE_ID}`;

    console.log(`Targeting App (Engine): ${name}`);

    try {
        // 1. Get current config
        const [engine] = await client.getEngine({ name });
        console.log("Current Data Stores:", engine.dataStoreIds);

        // 2. Remove the datastore ID
        // We want to clear it so the user can start fresh
        const updatedEngine = {
            name: name,
            dataStoreIds: [] // Empty list to disconnect everything
        };

        const request = {
            engine: updatedEngine,
            updateMask: { paths: ['data_store_ids'] }
        };

        console.log("🚀 Disconnecting all Data Stores...");
        const [operation] = await client.updateEngine(request);

        console.log("Waiting for operation...");
        // UpdateEngine might be LRO (Long Running Operation) or immediate depending on API version.
        // Check if 'operation' is the result or an LRO object.
        // In Node SDK, usually returns [result] for non-LRO, or [operation] for LRO.
        // UpdateEngine is usually LRO.

        // Wait logic if LRO
        if (operation.promise) {
            await operation.promise();
        }

        console.log("✅ Successfully Disconnected!");
        console.log("Now you can go to the console and DELETE the data store, or just Add a new one.");

    } catch (e) {
        console.error("❌ Detach Failed:", e.message);
    }
}

detachDataStore();
