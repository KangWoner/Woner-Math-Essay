
import { DocumentServiceClient } from '@google-cloud/discoveryengine';
import dotenv from 'dotenv';

dotenv.config();

const PROJECT_ID = 'gen-lang-client-0999810289';
const ENGINE_ID = 'university-search-v2_1766050027379';
const LOCATION = 'global';
const COLLECTION = 'default_collection';
const BUCKET_URI = 'gs://ai-studio-bucket-567704342917-us-west1/textbook_data/건국대/2025/*'; // Target specific folder

async function importDocuments() {
    const client = new DocumentServiceClient({ fallback: 'rest' });

    // Construct the parent resource path
    // For Gen App Builder, it is often: projects/{project}/locations/{location}/collections/{collection}/dataStores/{data_store}/branches/{branch}
    // But since index.js used 'engines', let's try 'engines' first. The SDK usually normalizes this.
    // However, for ImportDocuments, we usually target the branch.
    // Let's try: projects/.../dataStores/.../branches/default_branch
    // Note: ENGINE_ID is often the DATA_STORE_ID in the new API.

    const parent = `projects/${PROJECT_ID}/locations/${LOCATION}/collections/${COLLECTION}/engines/${ENGINE_ID}/branches/default_branch`;

    console.log(`Target Parent: ${parent}`);
    console.log(`Source URI: ${BUCKET_URI}`);

    const request = {
        parent: parent,
        gcsSource: {
            inputUris: [BUCKET_URI],
            dataSchema: 'content' // Automatic content detection
        },
        reconciliationMode: 'INCREMENTAL' // Add new files, keep old ones
    };

    try {
        console.log("Starting Import Operation...");
        const [operation] = await client.importDocuments(request);
        console.log("Import started. Operation Name:", operation.name);

        console.log("Waiting for operation to complete...");
        const [response] = await operation.promise();
        console.log("Import Completed!");
        console.log("Success Count:", response.errorSamples ? response.errorSamples.length : "All good");
    } catch (e) {
        console.error("Import Failed:", e.message);
        console.error("Details:", JSON.stringify(e, null, 2));
    }
}

importDocuments();
