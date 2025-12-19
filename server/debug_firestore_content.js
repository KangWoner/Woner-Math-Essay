
import admin from 'firebase-admin';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

// Auto-detect credentials
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const defaultPath = 'C:\\Users\\Hansung\\AppData\\Roaming\\gcloud\\application_default_credentials.json';
    if (fs.existsSync(defaultPath)) {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = defaultPath;
    }
}

admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: 'gen-lang-client-0999810289' // Force the project ID used in index.js
});

const db = admin.firestore();

async function checkData() {
    console.log("Checking Sookmyung (숙명여대) doc...");
    // We saw ID 'arif1m5KO0pOwjK12zYA' for Sookmyung in previous list
    // Let's get it directly or via query
    const snapshot = await db.collection('knowledge_base_logs')
        .where('university', '==', '숙명여대')
        .limit(1)
        .get();

    if (snapshot.empty) {
        console.log("No Sookmyung doc found (unexpected).");
        return;
    }

    const doc = snapshot.docs[0];
    const data = doc.data();
    console.log(`\n[Doc ID: ${doc.id}]`);
    console.log(`- Keys: ${Object.keys(data).join(', ')}`);
    // Explicitly check for large text fields
    const content = data.content || data.text || data.extracted_text;
    console.log(`- Has Text Content? ${!!content} (Length: ${content ? content.length : 0})`);
    console.log(`- PDF URL: ${data.url || data.file_url}`);
}

checkData();
```
