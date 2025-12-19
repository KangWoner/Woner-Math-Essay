
import { DataStoreServiceClient } from '@google-cloud/discoveryengine';
import dotenv from 'dotenv';

dotenv.config();

const PROJECT_ID = 'gen-lang-client-0999810289';
const LOCATION = 'global';
const COLLECTION = 'default_collection';

async function listDataStores() {
    const client = new DataStoreServiceClient({ fallback: 'rest' });
    const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}`;

    try {
        console.log(`Listing DataStores in: ${parent}`);
        const [dataStores] = await client.listDataStores({ parent });
        console.log("Found DataStores:");
        dataStores.forEach(ds => {
            console.log(`- ID: ${ds.name.split('/').pop()}`);
            console.log(`  Name: ${ds.displayName}`);
            console.log(`  Full Name: ${ds.name}`);
        });
    } catch (e) {
        console.error("Error listing DataStores:", e.message);
    }
}

listDataStores();
