
import admin from 'firebase-admin';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { getStorage } from 'firebase-admin/storage';

dotenv.config();

// Auto-detect credentials
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const defaultPath = 'C:\\Users\\Hansung\\AppData\\Roaming\\gcloud\\application_default_credentials.json';
    if (fs.existsSync(defaultPath)) {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = defaultPath;
    }
}

// Init Firebase Admin
if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: 'gen-lang-client-0999810289'
    });
}

const db = admin.firestore();
const storage = getStorage();

async function getValidBucket() {
    const candidateBuckets = [
        'gen-lang-client-0999810289.appspot.com',
        'ai-studio-bucket-567704342917-us-west1',
        'math-essay-drive_cloudbuild'
    ];

    console.log("🔍 Selecting a valid bucket...");

    for (const name of candidateBuckets) {
        try {
            const bucket = storage.bucket(name);
            const [exists] = await bucket.exists();
            if (exists) {
                console.log(`✅ Bucket found: ${name}`);
                return bucket;
            } else {
                console.log(`⚠️ Bucket check failed: ${name} (Not found)`);
            }
        } catch (e) {
            console.log(`⚠️ Bucket check failed: ${name} (${e.message})`);
        }
    }

    throw new Error("No valid storage bucket found.");
}

async function uploadFile(filePath, university, year, docType = '선행학습 영향평가 보고서') {
    try {
        if (!fs.existsSync(filePath)) {
            console.error(`❌ File not found: ${filePath}`);
            return;
        }

        const fileName = path.basename(filePath);
        console.log(`🚀 Starting upload for: ${fileName}`);

        const bucket = await getValidBucket();
        console.log(`   Target Bucket: ${bucket.name}`);

        // 1. Upload to Storage
        const destination = `textbook_data/${university}/${year}/${docType.replace(/\s+/g, '_')}_${fileName}`;
        const [file] = await bucket.upload(filePath, {
            destination: destination,
            metadata: {
                contentType: 'application/pdf',
            },
        });

        console.log(`✅ Storage Upload Complete: ${destination}`);

        // 2. Skip Signed URL (Permission Issue Bypass)
        // Using GCS URI is safer for backend processing and avoids signing permission errors.
        const url = `gs://${bucket.name}/${destination}`;
        console.log(`ℹ️ Signed URL skipped. Using GCS URI: ${url}`);

        // 3. Save to Firestore
        await db.collection('knowledge_base_logs').add({
            university: university,
            year: year,
            docType: docType,
            fileName: fileName,
            url: url,
            source: 'admin_script_upload',
            uploadedAt: admin.firestore.FieldValue.serverTimestamp(),
            uploader: 'admin_script'
        });

        console.log(`✅ Firestore Log Saved.`);
        console.log(`\n🎉 UPLOAD SUCCESS!`);
        console.log(`1. File is in GCS: gs://${bucket.name}/${destination}`);
        console.log(`2. Firestore metadata added.`);
        console.log(`WARNING: You must now import 'gs://${bucket.name}/${destination}' into Vertex AI Search Console for it to be searchable.`);

    } catch (error) {
        console.error("❌ Upload Failed:", error);
    }
}

// CLI Args: node upload_tool.js <file> <uni> <year>
const args = process.argv.slice(2);
if (args.length < 3) {
    console.log("Usage: node upload_tool.js <Filename> <University> <Year>");
} else {
    // Rejoin args if filename has spaces but was split (handled by shell quoting usually, but just in case)
    // Actually standard node args handle quotes.
    uploadFile(args[0], args[1], args[2]);
}
