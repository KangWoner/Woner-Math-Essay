
import { Storage } from '@google-cloud/storage';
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

const BUCKET_NAME = 'ai-studio-bucket-567704342917-us-west1';
const PREFIX = 'textbook_data/건국대/2025/';

async function checkUpload() {
    const storage = new Storage();

    try {
        console.log(`Checking bucket: ${BUCKET_NAME}`);
        console.log(`Looking in folder: ${PREFIX}`);

        const [files] = await storage.bucket(BUCKET_NAME).getFiles({ prefix: PREFIX });

        if (files.length === 0) {
            console.log("❌ No files found in this location.");
        } else {
            console.log(`✅ Found ${files.length} file(s):`);
            files.forEach(file => {
                console.log(`   - ${file.name} (${(file.metadata.size / 1024 / 1024).toFixed(2)} MB)`);
                console.log(`     Last Updated: ${file.metadata.updated}`);
            });
        }
    } catch (e) {
        console.error("Error checking storage:", e.message);
    }
}

checkUpload();
