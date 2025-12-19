
import { Storage } from '@google-cloud/storage';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const defaultPath = 'C:\\Users\\Hansung\\AppData\\Roaming\\gcloud\\application_default_credentials.json';
    if (fs.existsSync(defaultPath)) {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = defaultPath;
    }
}

async function listBuckets() {
    try {
        const storage = new Storage();
        const [buckets] = await storage.getBuckets();
        console.log("Existing Buckets:");
        buckets.forEach(bucket => {
            console.log(`- ${bucket.name}`);
        });
    } catch (e) {
        console.error("Error listing buckets:", e);
    }
}

listBuckets();
