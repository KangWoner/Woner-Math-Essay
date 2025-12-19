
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

const SOURCE_BUCKET = 'ai-studio-bucket-567704342917-us-west1';
const SOURCE_FILE = 'textbook_data/건국대/2025/선행학습_영향평가_보고서_건국대학교 2025학년도 선행학습영향평가 결과 보고서.pdf';

const TARGET_BUCKET = 'hamath-knowledge-base';
// Target structure: The configured URI is gs://hamath-knowledge-base/** so we can preserve structure
const TARGET_FILE = 'textbook_data/건국대/2025/선행학습_영향평가_보고서_건국대학교 2025학년도 선행학습영향평가 결과 보고서.pdf';

async function moveFile() {
    const storage = new Storage();

    try {
        console.log(`Checking Source: ${SOURCE_BUCKET}`);
        const sourceBucket = storage.bucket(SOURCE_BUCKET);
        const sourceFile = sourceBucket.file(SOURCE_FILE);
        const [exists] = await sourceFile.exists();

        if (!exists) {
            console.error("❌ Source file not found!");
            return;
        }

        console.log(`Checking Target Bucket: ${TARGET_BUCKET}`);
        const targetBucket = storage.bucket(TARGET_BUCKET);
        const [targetExists] = await targetBucket.exists();

        if (!targetExists) {
            console.error(`❌ Target bucket '${TARGET_BUCKET}' does not exist or valid credentials missing.`);
            return;
        }

        console.log("🚀 Copying file to correct bucket...");
        await sourceFile.copy(targetBucket.file(TARGET_FILE));

        console.log("✅ File copied successfully!");
        console.log(`New Location: gs://${TARGET_BUCKET}/${TARGET_FILE}`);

    } catch (e) {
        console.error("Error moving file:", e.message);
    }
}

moveFile();
