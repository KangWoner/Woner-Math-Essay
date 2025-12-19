import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { db, storage, auth, googleProvider } from '../firebaseConfig';
import { collection, addDoc, serverTimestamp, doc, setDoc, getDoc, updateDoc, increment, arrayUnion, getDocs } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, uploadBytesResumable } from 'firebase/storage';
import { Upload, Check, AlertCircle, ArrowRight, User as UserIcon } from 'lucide-react';
import { signInWithPopup, onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';

// Simplified Admin Main Component
const AdminLogin = ({ onLogin }: { onLogin: (user: FirebaseUser) => void }) => {
    const handleLogin = async () => {
        try {
            console.log("Attempting Google Sign-In with project:", auth.app.options.projectId);
            const result = await signInWithPopup(auth, googleProvider);
            onLogin(result.user);
        } catch (error: any) {
            console.error("Login Error Detailed:", error);

            let msg = `로그인 실패: ${error.message}`;
            if (error.code === 'auth/configuration-not-found' || error.code === 'auth/operation-not-allowed') {
                msg = `⚠️ 설정 오류 (Project: ${auth.app.options.projectId})\n\nFirebase Console > Authentication > Sign-in method 탭에서\n'Google' 로그인을 '사용 설정(Enable)' 해주세요.`;
            } else if (error.code === 'auth/popup-closed-by-user') {
                msg = "로그인 창이 닫혔습니다.";
            } else if (error.code === 'auth/unauthorized-domain') {
                msg = `⚠️ 도메인 승인 필요\nFirebase Console > Authentication > Settings > Authorized domains에\n현재 도메인(localhost 등)을 추가하세요.`;
            }
            alert(msg);
        }
    };

    return (
        <div className="flex flex-col items-center justify-center p-10 bg-slate-100 rounded-3xl min-h-[400px]">
            <h2 className="text-2xl font-bold mb-6 text-slate-800">관리자 로그인</h2>
            <button
                onClick={handleLogin}
                className="flex items-center gap-3 px-8 py-4 bg-white border border-slate-200 rounded-xl shadow-lg hover:shadow-xl transition-all font-bold text-slate-700 hover:text-indigo-600"
            >
                <img src="https://www.google.com/favicon.ico" alt="G" className="w-6 h-6" />
                Google 계정으로 계속하기
            </button>
        </div>
    );
};

// Type Definitions for Staged Process
type BulkItem = {
    id: string;
    originalLine: string;
    university: string;
    year: string;
    examType: string;
    problemType: string;
    pUrl: string; // Direct URL
    sUrl: string; // Direct URL
    pFileName: string; // Local Filename
    sFileName: string; // Local Filename
    status: 'pending' | 'ready' | 'success' | 'error';
    message: string;
};

// Debug Component: Error Boundary
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: Error | null }> {
    constructor(props: any) {
        super(props);
        this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error: Error) {
        return { hasError: true, error };
    }
    componentDidCatch(error: Error, errorInfo: any) {
        console.error("Uncaught error:", error, errorInfo);
    }
    render() {
        if (this.state.hasError) {
            return (
                <div className="p-8 m-8 bg-red-50 border border-red-200 rounded-xl">
                    <h2 className="text-xl font-bold text-red-700 mb-4">⚠️ 시스템 오류가 발생했습니다</h2>
                    <pre className="whitespace-pre-wrap text-sm text-red-600 bg-white p-4 rounded-lg border border-red-100 mb-4">
                        {this.state.error?.toString()}
                    </pre>
                    <button
                        onClick={() => window.location.reload()}
                        className="px-4 py-2 bg-red-600 text-white rounded-lg font-bold hover:bg-red-700"
                    >
                        페이지 새로고침
                    </button>
                </div>
            );
        }
        return this.props.children;
    }
}

const AdminContentManagerBase: React.FC = () => {
    const navigate = useNavigate();
    // === Global State ===
    // [FIX] Restore REAL Authentication. 
    // The dummy user caused "Permission Denied" database errors (infinite loading).
    // We must log in for the database to accept our data.
    const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
    const [mode, setMode] = useState<'single' | 'bulk'>('single');

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            setCurrentUser(user);
        });
        return () => unsubscribe();
    }, []);

    // Require Login
    // Auth check moved to render phase to respect React Hooks rules


    // === Single Upload State ===
    const [university, setUniversity] = useState('');
    const [examYear, setExamYear] = useState('');
    const [problemNumber, setProblemNumber] = useState('');

    // Toggle: 'file' or 'url'
    const [inputType, setInputType] = useState<'file' | 'url'>('file');

    // File State
    const [file, setFile] = useState<File | null>(null);
    const [solutionFile, setSolutionFile] = useState<File | null>(null);

    // URL State
    const [problemUrlInput, setProblemUrlInput] = useState('');
    const [solutionUrlInput, setSolutionUrlInput] = useState('');

    const [singleStatus, setSingleStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle');

    // === Bulk Upload State (Staged) ===
    const [bulkType, setBulkType] = useState<'problem' | 'kb'>('problem'); // NEW: Sub-mode
    const [step, setStep] = useState<1 | 2 | 3>(1); // 1: Input, 2: Preview/Validate, 3: Uploading/Result
    const [csvContent, setCsvContent] = useState('');
    const [bulkProblemFiles, setBulkProblemFiles] = useState<Map<string, File>>(new Map());
    const [bulkSolutionFiles, setBulkSolutionFiles] = useState<Map<string, File>>(new Map());

    // Analysis Results
    const [parsedItems, setParsedItems] = useState<BulkItem[]>([]);

    // Execution State
    const [progress, setProgress] = useState({ current: 0, total: 0, success: 0, fail: 0 });
    const [logs, setLogs] = useState<string[]>([]);
    const [resultCsv, setResultCsv] = useState('');

    // --- Single Upload Handlers ---
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, type: 'problem' | 'solution') => {
        if (e.target.files && e.target.files[0]) {
            if (type === 'problem') setFile(e.target.files[0]);
            else setSolutionFile(e.target.files[0]);
        }
    };

    // Documents State
    const [docType, setDocType] = useState('선행학습 영향평가 보고서');

    const handleSingleUpload = async () => {
        // Validation
        if (!university || !examYear || !problemNumber) {
            alert('기본 정보(대학, 학년도, 번호)를 입력해주세요.');
            return;
        }

        if (inputType === 'file' && !file) {
            alert('문제 파일(PDF)은 필수입니다.');
            return;
        }
        if (inputType === 'url' && !problemUrlInput) {
            alert('문제 URL은 필수입니다.');
            return;
        }

        setSingleStatus('uploading');
        try {
            let problemUrl = '';
            let solutionUrl = '';

            // CASE A: File Upload
            if (inputType === 'file' && file) {
                const problemStoragePath = `textbook_data/${university}/${examYear}/${problemNumber}_problem_${file.name}`;
                const problemRef = ref(storage, problemStoragePath);
                await uploadBytes(problemRef, file);
                problemUrl = await getDownloadURL(problemRef);

                if (solutionFile) {
                    const solutionPath = `textbook_data/${university}/${examYear}/${problemNumber}_solution_${solutionFile.name}`;
                    const solutionRef = ref(storage, solutionPath);
                    await uploadBytes(solutionRef, solutionFile);
                    solutionUrl = await getDownloadURL(solutionRef);
                }
            }
            // CASE B: Direct URL Input
            else {
                problemUrl = problemUrlInput;
                solutionUrl = solutionUrlInput;
            }

            // Write to Firestore
            await addDoc(collection(db, 'textbook_problems'), {
                university, examYear, problemNumber,
                problemImageUrl: problemUrl,
                problemStoragePath: inputType === 'file' ? 'managed_by_storage' : 'external_url',
                solutionImageUrl: solutionUrl,
                createdAt: serverTimestamp(),
            });

            setSingleStatus('success');

            // Reset Fields
            setProblemNumber('');
            setFile(null); setSolutionFile(null);
            setProblemUrlInput(''); setSolutionUrlInput('');

            alert(`업로드 성공! (${inputType === 'url' ? 'URL 등록' : '파일 업로드'})`);
        } catch (error: any) {
            console.error(error);
            setSingleStatus('error');
            alert(`등록 실패!\n오류 내용: ${error.message}`);
        }
    };

    // KB State
    const [kbInputType, setKbInputType] = useState<'file' | 'url'>('file');
    const [kbUrlInput, setKbUrlInput] = useState('');
    const [kbFile, setKbFile] = useState<File | null>(null); // NEW: Separate state for KB file
    const [uploadPercent, setUploadPercent] = useState(0); // NEW: Progress tracking

    const handleKnowledgeBaseUpload = async () => {
        if (!university || !examYear) {
            alert('대학과 학년도를 먼저 입력해주세요 (상단 입력폼 이용)');
            return;
        }

        if (kbInputType === 'file' && !kbFile) {
            alert('업로드할 PDF 파일을 선택해주세요.');
            return;
        }
        if (kbInputType === 'url' && !kbUrlInput) {
            alert('URL을 입력해주세요.');
            return;
        }

        setSingleStatus('uploading');
        setUploadPercent(0);

        try {
            let downloadUrl = '';
            let fileName = '';

            // CASE A: File Upload with Progress
            if (kbInputType === 'file' && kbFile) {
                fileName = kbFile.name;
                const storagePath = `textbook_data/${university}/${examYear}/${docType.replace(/\s+/g, '_')}_${fileName}`;
                const fileRef = ref(storage, storagePath);

                // Use Resumable Upload
                const uploadTask = uploadBytesResumable(fileRef, kbFile);

                downloadUrl = await new Promise<string>((resolve, reject) => {
                    uploadTask.on('state_changed',
                        (snapshot: any) => {
                            const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                            setUploadPercent(Math.round(progress));
                        },
                        (error: any) => reject(error),
                        async () => {
                            const url = await getDownloadURL(uploadTask.snapshot.ref);
                            resolve(url);
                        }
                    );
                });
            }
            // CASE B: URL
            else {
                fileName = 'External URL Link';
                downloadUrl = kbUrlInput;
                setUploadPercent(100); // Instant
            }

            // Save Log
            await addDoc(collection(db, 'knowledge_base_logs'), {
                university,
                year: examYear,
                docType,
                fileName,
                url: downloadUrl,
                source: kbInputType === 'file' ? 'storage' : 'external_url',
                uploadedAt: serverTimestamp(),
                uploader: currentUser?.email
            });

            setSingleStatus('success');
            setKbFile(null);
            setKbUrlInput('');
            setUploadPercent(0);
            alert(`[${docType}] 등록 성공!`);

        } catch (error: any) {
            console.error(error);
            setSingleStatus('error');
            alert('등록 실패: ' + error.message);
        }
    };


    // --- Helper: Metadata Parser ---
    const parseMetadataFromTitle = (title: string) => {
        let year = '2025';
        const yearMatch = title.match(/20\d\d/);
        if (yearMatch) year = yearMatch[0];

        let university = title.split(' ')[0];
        if (!isNaN(Number(university))) university = 'Unknown';

        let examType = '기출';
        if (title.includes('모의')) examType = '모의';

        let problemType = '자연계열';
        const parenMatch = title.match(/\((.*?)\)/);
        if (parenMatch) problemType = parenMatch[1];
        else {
            if (title.includes('인문')) problemType = '인문계열';
            else if (title.includes('약학')) problemType = '약학';
            else if (title.includes('의예')) problemType = '의예';
        }
        return { university, year, examType, problemType };
    };

    // --- Step 1 Actions: File Handling ---
    const handleBulkFileChange = (e: React.ChangeEvent<HTMLInputElement>, type: 'prob' | 'sol') => {
        if (!e.target.files) return;
        const newMap = new Map<string, File>();
        Array.from(e.target.files).forEach(f => newMap.set(f.name.normalize('NFC'), f));

        if (type === 'prob') setBulkProblemFiles(newMap);
        else setBulkSolutionFiles(newMap);
    };

    // --- Step 1 -> 2: Analyze Data ---
    const analyzeData = () => {
        if (!csvContent.trim()) {
            alert('CSV 데이터를 입력해주세요.');
            return;
        }

        const lines = csvContent.trim().split('\n');
        const items: BulkItem[] = [];

        lines.forEach((line, idx) => {
            if (!line.trim()) return;
            if (idx === 0 && (line.includes('대학') || line.includes('University'))) return; // Skip Header

            // Split by tab or comma
            let parts = line.split('\t');
            if (parts.length < 2) parts = line.split(',');

            // Clean up quotes and whitespace: " http://... " -> http://...
            parts = parts.map(s => s.trim().replace(/^['"]|['"]$/g, ''));

            const item: BulkItem = {
                id: Math.random().toString(36).substr(2, 9),
                originalLine: line,
                university: '', year: '', examType: '', problemType: '',
                pUrl: '', sUrl: '', pFileName: '', sFileName: '',
                status: 'pending', message: ''
            };

            // === MODE: Knowledge Base (KB) ===
            if (bulkType === 'kb') {
                // Expected: [University], [Year], [DocType], [URL]
                if (parts.length >= 4) {
                    item.university = parts[0];
                    item.year = parts[1];
                    item.problemType = parts[2]; // Using problemType field to store DocType
                    item.pUrl = parts[3]; // Using pUrl to store Document URL

                    if (!item.pUrl.startsWith('http')) {
                        item.status = 'error';
                        item.message = '❌ URL 형식이 올바르지 않습니다 (http로 시작해야 함)';
                    } else {
                        item.status = 'ready';
                    }
                } else {
                    item.status = 'error';
                    item.message = '❌ 형식 오류: 대학,학년도,문서유형,URL 순서로 입력하세요.';
                }
            }
            // === MODE: Problems (Default) ===
            else {
                // Smart Parsing
                // Mode A: [Title], [P_URL], [S_URL]
                if (parts.length === 3 && (parts[1].toLowerCase().includes('http') || parts[2]?.toLowerCase().includes('http'))) {
                    const meta = parseMetadataFromTitle(parts[0]);
                    item.university = meta.university;
                    item.year = meta.year;
                    item.examType = meta.examType;
                    item.problemType = meta.problemType;
                    item.pUrl = parts[1];
                    item.sUrl = parts[2] || '';
                    item.status = 'ready';
                }
                // Mode B: [Uni], [Year], [ExType], [PrType], [P_Token], [S_Token]
                else if (parts.length >= 5) {
                    item.university = parts[0];
                    item.year = parts[1];
                    item.examType = parts[2];
                    item.problemType = parts[3];

                    const pToken = parts[4];
                    const sToken = parts[5] || '';

                    if (pToken.startsWith('http')) {
                        item.pUrl = pToken;
                        item.sUrl = sToken;
                        item.status = 'ready';
                    } else {
                        item.pFileName = pToken.normalize('NFC');
                        item.sFileName = sToken ? sToken.normalize('NFC') : '';

                        // Validate File Existence Locally
                        if (!bulkProblemFiles.has(item.pFileName)) {
                            item.status = 'error';
                            item.message = `❌ 문제 파일 없음: ${item.pFileName}`;
                        } else {
                            item.status = 'ready'; // File exists!
                        }
                    }
                } else {
                    item.status = 'error';
                    item.message = '❌ 형식 오류 (데이터 부족)';
                }
            }

            if (item.university === 'Unknown' || !item.university) {
                item.status = 'error';
                item.message = '❌ 대학명 확인 불가';
            }

            items.push(item);
        });

        setParsedItems(items);
        setStep(2); // Move to Preview
    };

    // --- Step 2 -> 3: Execute Upload (Strictly Sequential) ---
    const executeUpload = async () => {
        const readyItems = parsedItems.filter(i => i.status === 'ready');
        if (readyItems.length === 0) {
            alert('업로드할 수 있는 정상 데이터가 0건입니다.');
            return;
        }

        setStep(3);
        setProgress({ current: 0, total: readyItems.length, success: 0, fail: 0 });
        setLogs([]);
        setResultCsv(bulkType === 'kb' ? '대학교,학년도,문서유형,URL,상태\n' : '대학교,학년도,기출/모의,문제유형,문제파일URL,해설파일URL\n');

        setLogs(prev => [`🚀 총 ${readyItems.length}건 1:1 순차처리 시작...`, ...prev]);

        for (let i = 0; i < readyItems.length; i++) {
            const item = readyItems[i];

            // Force UI update to show progress
            await new Promise(resolve => setTimeout(resolve, 20));

            try {
                // === KB BULK MODE ===
                if (bulkType === 'kb') {
                    await addDoc(collection(db, 'knowledge_base_logs'), {
                        university: item.university,
                        year: item.year,
                        docType: item.problemType, // Storing docType in problemType field for CSV parsing convenience
                        url: item.pUrl,
                        fileName: 'Bulk Imported URL',
                        uploadedAt: serverTimestamp(),
                        uploader: currentUser?.email,
                        source: 'bulk_csv'
                    });
                    // Update Result CSV
                    setResultCsv(p => p + `${item.university},${item.year},${item.problemType},"${item.pUrl}",성공\n`);
                    setLogs(prev => [`✅ [${i + 1}/${readyItems.length}] KB 등록: ${item.university} ${item.year}`, ...prev.slice(0, 4)]);
                }
                // === PROBLEM BULK MODE ===
                else {
                    let pUrl = item.pUrl;
                    let sUrl = item.sUrl;

                    // 1. File Upload (if no URL)
                    if (!pUrl && item.pFileName) {
                        const pFile = bulkProblemFiles.get(item.pFileName);
                        const sFile = item.sFileName ? bulkSolutionFiles.get(item.sFileName) : null;

                        if (!pFile) throw new Error("File missing locally");

                        const pRef = ref(storage, `textbook_data/${item.university}/${item.year}/${item.examType}/${item.pFileName}`);
                        await uploadBytes(pRef, pFile);
                        pUrl = await getDownloadURL(pRef);

                        if (sFile) {
                            const sRef = ref(storage, `textbook_data/${item.university}/${item.year}/${item.examType}/${item.sFileName}`);
                            await uploadBytes(sRef, sFile);
                            sUrl = await getDownloadURL(sRef);
                        }
                    }

                    // 2. Firestore Add (Individual)
                    await addDoc(collection(db, 'textbook_problems'), {
                        university: item.university,
                        examYear: item.year,
                        examType: item.examType,
                        problemType: item.problemType,
                        problemImageUrl: pUrl,
                        problemStoragePath: item.pUrl ? 'external_url' : 'managed_by_storage',
                        solutionImageUrl: sUrl || '',
                        uploadedAt: serverTimestamp()
                    });

                    // Update Success
                    setResultCsv(p => p + `${item.university},${item.year},${item.examType},${item.problemType},"${pUrl}","${sUrl}"\n`);
                    const logMsg = `[${i + 1}/${readyItems.length}] 완료: ${item.university} ${item.year}`;
                    setLogs(prev => [`✅ ${logMsg}`, ...prev.slice(0, 4)]);
                }

                setProgress(prev => ({ ...prev, current: prev.current + 1, success: prev.success + 1 }));

            } catch (e: any) {
                console.error(e);
                setProgress(prev => ({ ...prev, current: prev.current + 1, fail: prev.fail + 1 }));
                setLogs(prev => [`❌ [${i + 1}/${readyItems.length}] 실패: ${item.university} - ${e.message}`, ...prev]);
            }
        }

        // 3. Update University Index (Aggregated Data)
        setLogs(prev => [`📊 대학별 데이터 인덱싱 중...`, ...prev]);

        // Aggregate unique Universities and Years from this batch
        const uniStats = new Map<string, Set<string>>(); // UniName -> Set<Year>
        readyItems.forEach(item => {
            if (!uniStats.has(item.university)) {
                uniStats.set(item.university, new Set());
            }
            uniStats.get(item.university)?.add(item.year);
        });

        for (const [uniName, years] of uniStats.entries()) {
            try {
                // Determine ID (simple lowercase)
                // Determine ID (simple lowercase)
                // const uniId = uniName.replace(/\s+/g, '').toLowerCase(); // Unused
                // Better to map to canonical ID if possible, but for now use name as ID or generic ID
                // Better to map to canonical ID if possible, but for now use name as ID or generic ID

                const uniRef = doc(db, 'universities', uniName); // Use Name as ID for simplicity
                const yearArray = Array.from(years);

                // Check if exists
                const snap = await getDoc(uniRef);
                if (!snap.exists()) {
                    await setDoc(uniRef, {
                        id: uniName,
                        name: uniName,
                        type: 'General', // Default
                        availableYears: yearArray,
                        problemCount: 1 // Start count (will be incremented by loop logic? No, let's just increment by batch size)
                        // Actually, we should count how many items for this uni in THIS batch
                    });
                } else {
                    await updateDoc(uniRef, {
                        availableYears: arrayUnion(...yearArray)
                    });
                }

                // Increment Count
                const countInBatch = readyItems.filter(i => i.university === uniName).length;
                await updateDoc(uniRef, {
                    problemCount: increment(countInBatch)
                });

                setLogs(prev => [`✅ [인덱싱] ${uniName} (+${countInBatch}문제) 업데이트 완료`, ...prev]);
            } catch (e) {
                console.error("Index Update Error", e);
            }
        }

        setLogs(prev => [`🏁 **모든 작업 종료**`, ...prev]);
    };

    // --- Sync Existing Data ---
    const handleSyncData = async () => {
        if (!confirm("기존에 업로드된 모든 문제 데이터를 스캔하여 '대학별 인덱스'를 재구축합니다.\n진행하시겠습니까?")) return;

        try {
            const snap = await getDocs(collection(db, 'textbook_problems'));
            if (snap.empty) {
                alert("데이터가 없습니다.");
                return;
            }

            const uniStats = new Map<string, Set<string>>(); // UniName -> Years
            const uniCounts = new Map<string, number>(); // UniName -> Count

            const bulkUpdates: any[] = [];

            snap.forEach(docSnap => {
                const data = docSnap.data();
                let u = data.university;
                const y = data.examYear;

                // --- Migration Logic: Yonsei Mirae Separation ---
                if (u === "연세대" || u === "연세대학교") {
                    const checkStr = `${data.problemImageUrl || ''} ${data.examType || ''} ${data.problemType || ''}`;
                    if (checkStr.includes("미래")) {
                        u = "연세(미래)";
                        // Queue Update
                        bulkUpdates.push(updateDoc(doc(db, 'textbook_problems', docSnap.id), { university: "연세(미래)" }));
                    }
                }
                // ------------------------------------------------

                if (!u) return;

                if (!uniStats.has(u)) uniStats.set(u, new Set());
                if (y) uniStats.get(u)?.add(y);

                uniCounts.set(u, (uniCounts.get(u) || 0) + 1);
            });

            // Execute Migrations if any
            if (bulkUpdates.length > 0) {
                await Promise.all(bulkUpdates);
                alert(`${bulkUpdates.length}건의 연세(미래) 데이터를 분리했습니다.`);
            }

            // Update Universities
            for (const [uniName, years] of uniStats.entries()) {
                const uniRef = doc(db, 'universities', uniName);
                await setDoc(uniRef, {
                    id: uniName,
                    name: uniName,
                    type: 'General',
                    availableYears: Array.from(years).sort().reverse(),
                    problemCount: uniCounts.get(uniName) || 0
                }, { merge: true });
            }

            alert(`✅ 동기화 완료!\n총 ${snap.size}개 문제를 ${uniStats.size}개 대학으로 분류했습니다.`);
        } catch (e: any) {
            console.error(e);
            alert("동기화 실패: " + e.message);
        }
    };

    // --- Render Logic ---
    const resetBulk = () => {
        setStep(1);
        setParsedItems([]);
        setCsvContent('');
        setResultCsv('');
        setLogs([]);
        setProgress({ current: 0, total: 0, success: 0, fail: 0 });
    };

    // Require Login (Render Phase)
    if (!currentUser) {
        return (
            <div className="max-w-4xl mx-auto p-8 mt-10">
                <AdminLogin onLogin={setCurrentUser} />
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto p-8 bg-white rounded-3xl shadow-xl mt-10 border border-slate-100">
            <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2 text-sm text-slate-500">
                    <UserIcon size={16} />
                    관리자: <span className="font-bold text-indigo-600">{currentUser.email}</span>
                </div>
                <button
                    onClick={() => auth.signOut()}
                    className="text-xs text-slate-400 hover:text-red-500 underline"
                >
                    로그아웃
                </button>
            </div>

            <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-bold flex items-center gap-3 text-slate-800">
                    <Upload className="text-indigo-600" size={32} />
                    교재 콘텐츠 관리자
                </h2>
                <button
                    onClick={() => navigate('/')}
                    className="bg-white text-slate-600 px-4 py-2 rounded-xl text-sm font-bold border border-slate-200 hover:bg-slate-50 transition-colors shadow-sm"
                >
                    🏠 메인으로
                </button>
            </div>

            {/* Top Tabs */}
            <div className="flex gap-6 mb-8 border-b-2 border-slate-100">
                <button onClick={() => setMode('single')} className={`pb-3 font-bold px-4 text-lg transition-colors ${mode === 'single' ? 'text-indigo-600 border-b-2 border-indigo-600 -mb-0.5' : 'text-slate-400 hover:text-slate-600'}`}>
                    단일 업로드
                </button>
                <button onClick={() => setMode('bulk')} className={`pb-3 font-bold px-4 text-lg transition-colors ${mode === 'bulk' ? 'text-indigo-600 border-b-2 border-indigo-600 -mb-0.5' : 'text-slate-400 hover:text-slate-600'}`}>
                    🚀 일괄 업로드 (v2.0)
                </button>
                <div className="flex-1 text-right">
                    <button onClick={handleSyncData} className="text-xs px-3 py-2 bg-slate-100 text-slate-500 rounded-lg hover:bg-slate-200 font-bold transition-colors">
                        🔄 기존 데이터 대학별 정리 (동기화)
                    </button>
                </div>
            </div>

            {/* Bulk Sub-Mode Toggle (Only visible in Bulk Mode) */}
            {mode === 'bulk' && (
                <div className="flex justify-center mb-6">
                    <div className="bg-slate-100 p-1 rounded-xl flex gap-1">
                        <button
                            onClick={() => setBulkType('problem')}
                            className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${bulkType === 'problem' ? 'bg-white shadow text-indigo-600' : 'text-slate-500'}`}
                        >
                            📝 기출문제 일괄 업로드
                        </button>
                        <button
                            onClick={() => setBulkType('kb')}
                            className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${bulkType === 'kb' ? 'bg-white shadow text-violet-600' : 'text-slate-500'}`}
                        >
                            📚 지식 베이스 일괄 업로드 (CSV)
                        </button>
                    </div>
                </div>
            )}

            {mode === 'single' ? (
                <div className="space-y-6">
                    {/* (Keep existing single upload form) */}
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-bold text-slate-600 mb-2">대학교</label>
                            <input
                                type="text"
                                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none transition-all"
                                placeholder="예: 연세대"
                                value={university}
                                onChange={(e) => setUniversity(e.target.value)}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-bold text-slate-600 mb-2">학년도</label>
                            <input
                                type="text"
                                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none transition-all"
                                placeholder="예: 2026"
                                value={examYear}
                                onChange={(e) => setExamYear(e.target.value)}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-slate-600 mb-2">문항 번호 / 식별자</label>
                        <input
                            type="text"
                            className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none transition-all"
                            placeholder="예: SET1-01 or 인문-1번"
                            value={problemNumber}
                            onChange={(e) => setProblemNumber(e.target.value)}
                        />
                    </div>

                    {/* Input Type Toggle */}
                    <div className="flex bg-slate-100 p-1 rounded-xl w-fit">
                        <button
                            onClick={() => setInputType('file')}
                            className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${inputType === 'file' ? 'bg-white shadow text-indigo-600' : 'text-slate-400'}`}
                        >
                            📁 파일 직접 업로드
                        </button>
                        <button
                            onClick={() => setInputType('url')}
                            className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${inputType === 'url' ? 'bg-white shadow text-indigo-600' : 'text-slate-400'}`}
                        >
                            🔗 URL 주소 입력
                        </button>
                    </div>

                    {inputType === 'file' ? (
                        <>
                            <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 transition-colors bg-slate-50/50">
                                <label className="block text-sm font-bold text-slate-600 mb-2">문제 파일 (PDF 필수)</label>
                                <input type="file" accept=".pdf" onChange={(e) => handleFileChange(e, 'problem')} className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 mb-2" />
                                {file && <p className="text-xs text-green-600 font-medium">선택됨: {file.name}</p>}
                            </div>

                            <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 transition-colors bg-slate-50/50">
                                <label className="block text-sm font-bold text-slate-600 mb-2">해설/모범답안 파일 (PDF 선택)</label>
                                <input type="file" accept=".pdf" onChange={(e) => handleFileChange(e, 'solution')} className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 mb-2" />
                                {solutionFile && <p className="text-xs text-green-600 font-medium">선택됨: {solutionFile.name}</p>}
                            </div>
                        </>
                    ) : (
                        <>
                            <div>
                                <label className="block text-sm font-bold text-slate-600 mb-2">문제 파일 URL (필수)</label>
                                <input
                                    type="text"
                                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-indigo-500 outline-none transition-all font-mono text-xs"
                                    placeholder="https://..."
                                    value={problemUrlInput}
                                    onChange={(e) => setProblemUrlInput(e.target.value)}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-slate-600 mb-2">해설/답안 URL (선택)</label>
                                <input
                                    type="text"
                                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-indigo-500 outline-none transition-all font-mono text-xs"
                                    placeholder="https://..."
                                    value={solutionUrlInput}
                                    onChange={(e) => setSolutionUrlInput(e.target.value)}
                                />
                            </div>
                        </>
                    )}

                    {singleStatus === 'success' && (
                        <div className="p-3 bg-green-100 text-green-700 rounded-lg flex items-center gap-2 text-sm font-bold animate-pulse">
                            <Check size={18} /> 업로드 성공! 다음 문제를 등록하세요.
                        </div>
                    )}
                    {singleStatus === 'error' && (
                        <div className="p-3 bg-red-100 text-red-700 rounded-lg flex items-center gap-2 text-sm font-bold">
                            <AlertCircle size={18} /> 업로드 실패. 다시 시도해주세요.
                        </div>
                    )}

                    <button
                        onClick={handleSingleUpload}
                        disabled={singleStatus === 'uploading'}
                        className={`w-full py-4 rounded-xl font-bold text-lg shadow-lg transition-all transform flex items-center justify-center gap-2 ${singleStatus === 'uploading' ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : 'bg-indigo-600 text-white hover:bg-indigo-700 hover:scale-[1.02]'}`}
                    >
                        {singleStatus === 'uploading' ? '업로드 중...' : '문제 등록하기'}
                    </button>

                    {/* NEW: Knowledge Base / Guidebook Upload Section */}
                    <div className="border-t border-slate-200 mt-8 pt-8">
                        <h3 className="text-xl font-bold text-slate-700 mb-4 flex items-center gap-2">
                            📚 지식 베이스 (가이드북/보고서) 업로드
                        </h3>
                        <p className="text-sm text-slate-500 mb-6 bg-slate-50 p-3 rounded">
                            * 여기에 업로드된 파일은 <strong>'대학별 입시 챗봇'</strong>의 지식으로 사용됩니다.<br />
                            * '선행학습 영향평가 보고서', '논술 가이드북' 등을 업로드하세요.
                        </p>

                        <div className="grid grid-cols-2 gap-4 mb-4">
                            <div>
                                <label className="block text-sm font-bold text-slate-600 mb-2">문서 유형</label>
                                <select
                                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200"
                                    value={docType}
                                    onChange={(e) => setDocType(e.target.value)}
                                >
                                    <option>선행학습 영향평가 보고서</option>
                                    <option>논술 가이드북</option>
                                    <option>모집요강</option>
                                    <option>기타 참고자료</option>
                                </select>
                            </div>
                        </div>

                        {/* KB Input Type Toggle */}
                        <div className="flex bg-slate-100 p-1 rounded-xl w-fit mb-4">
                            <button
                                onClick={() => setKbInputType('file')}
                                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${kbInputType === 'file' ? 'bg-white shadow text-indigo-600' : 'text-slate-400'}`}
                            >
                                📁 파일 직접 업로드
                            </button>
                            <button
                                onClick={() => setKbInputType('url')}
                                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${kbInputType === 'url' ? 'bg-white shadow text-indigo-600' : 'text-slate-400'}`}
                            >
                                🔗 URL 주소 입력
                            </button>
                        </div>

                        {kbInputType === 'file' ? (
                            <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 transition-colors bg-slate-50/50">
                                <label className="block text-sm font-bold text-slate-600 mb-2">지식 베이스 PDF 파일</label>
                                <input
                                    type="file"
                                    accept=".pdf"
                                    onChange={(e) => {
                                        if (e.target.files && e.target.files[0]) {
                                            setKbFile(e.target.files[0]);
                                        }
                                    }}
                                    className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 mb-2"
                                />
                                {kbFile && (
                                    <div className="text-xs font-medium flex gap-2">
                                        <span className="text-indigo-600">선택됨: {kbFile.name}</span>
                                        <span className="text-slate-400">({(kbFile.size / 1024 / 1024).toFixed(1)} MB)</span>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div>
                                <label className="block text-sm font-bold text-slate-600 mb-2">문서 URL (Google Drive 등)</label>
                                <input
                                    type="text"
                                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-indigo-500 outline-none transition-all font-mono text-xs"
                                    placeholder="https://..."
                                    value={kbUrlInput}
                                    onChange={(e) => setKbUrlInput(e.target.value)}
                                />
                                <p className="text-xs text-orange-500 mt-2">
                                    ⚠️ 주의: URL 등록 시, AI 검색 엔진이 해당 링크의 내용을 직접 읽지 못할 수 있습니다.<br />
                                    가능한 '파일 직접 업로드'를 권장합니다.
                                </p>
                            </div>
                        )}

                        <button
                            onClick={handleKnowledgeBaseUpload}
                            disabled={singleStatus === 'uploading'}
                            className={`w-full mt-4 py-4 rounded-xl font-bold text-lg shadow-lg transition-all transform flex items-center justify-center gap-2 ${singleStatus === 'uploading' ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : 'bg-slate-800 text-white hover:bg-black hover:scale-[1.02]'}`}
                        >
                            {singleStatus === 'uploading'
                                ? `지식 베이스에 등록 중... (${uploadPercent}%)`
                                : '지식 베이스에 등록하기'
                            }
                        </button>
                    </div>

                    {/* End Single Upload Section */}
                </div>
            ) : (
                // === BULK UPLOAD PIPELINE ===
                <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

                    {/* Status Bar */}
                    <div className="flex items-center justify-between bg-slate-50 p-4 rounded-xl">
                        <div className={`flex items-center gap-2 ${step >= 1 ? 'text-indigo-600 font-bold' : 'text-slate-400'}`}>
                            <span className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center">1</span> 데이터 입력
                        </div>
                        <ArrowRight className="text-slate-300" />
                        <div className={`flex items-center gap-2 ${step >= 2 ? 'text-indigo-600 font-bold' : 'text-slate-400'}`}>
                            <span className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center">2</span> 검증 및 매칭 ({parsedItems.length > 0 ? `${parsedItems.filter(i => i.status === 'ready').length}건 준비` : '대기'})
                        </div>
                        <ArrowRight className="text-slate-300" />
                        <div className={`flex items-center gap-2 ${step >= 3 ? 'text-indigo-600 font-bold' : 'text-slate-400'}`}>
                            <span className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center">3</span> 실행 및 완료
                        </div>
                    </div>

                    {/* Step 1: Input */}
                    {step === 1 && (
                        <div className="space-y-6">
                            <div className="p-4 bg-indigo-50 text-indigo-900 rounded-xl text-sm leading-relaxed whitespace-pre-line border border-indigo-100 shadow-sm">
                                <span className="font-bold text-lg block mb-2">📌 사용법 안내</span>
                                1. **형식 A (추천/URL)**: `[문제제목], [문제URL], [해설URL]` 형태로 붙여넣으세요.
                                2. **형식 B (파일)**: 아래에서 폴더를 먼저 선택하고, CSV에는 `... ,[파일명.pdf]`를 넣으세요.
                            </div>

                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-sm font-bold text-slate-600">CSV 텍스트 입력</label>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-slate-400">한글이 깨지나요? 👉</span>
                                    <div className="flex gap-1">
                                        <label className="cursor-pointer bg-slate-100 px-3 py-1 rounded text-xs font-bold text-slate-600 hover:bg-slate-200 flex items-center gap-1">
                                            📄 엑셀(EUC-KR)
                                            <input type="file" accept=".csv" className="hidden" onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (!file) return;
                                                const reader = new FileReader();
                                                reader.onload = (ev) => setCsvContent(ev.target?.result as string);
                                                reader.readAsText(file, 'euc-kr');
                                            }} />
                                        </label>
                                        <label className="cursor-pointer bg-indigo-50 px-3 py-1 rounded text-xs font-bold text-indigo-600 hover:bg-indigo-100 flex items-center gap-1">
                                            🌐 구글(UTF-8)
                                            <input type="file" accept=".csv" className="hidden" onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (!file) return;
                                                const reader = new FileReader();
                                                reader.onload = (ev) => setCsvContent(ev.target?.result as string);
                                                reader.readAsText(file, 'utf-8');
                                            }} />
                                        </label>
                                    </div>
                                </div>
                            </div>

                            <textarea
                                className="w-full h-48 p-4 rounded-xl bg-slate-50 border-2 border-slate-200 focus:border-indigo-500 outline-none text-sm font-mono transition-all resize-none"
                                placeholder={`예시 A (URL):\n가톨릭대 2025 논술(자연), http://..., http://...\n\n예시 B (파일):\n연세대,2025,기출,인문,file1.pdf,sol1.pdf`}
                                value={csvContent}
                                onChange={(e) => setCsvContent(e.target.value)}
                            />

                            <div className="grid grid-cols-2 gap-4">
                                <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-500 bg-white transition-all cursor-pointer group">
                                    <label className="block font-bold text-slate-600 mb-2 cursor-pointer group-hover:text-indigo-600">📁 문제 파일 폴더 (선택)</label>
                                    <input type="file" multiple {...{ webkitdirectory: "", directory: "" } as any} onChange={(e) => handleBulkFileChange(e, 'prob')} className="hidden" id="probFiles" />
                                    <label htmlFor="probFiles" className="cursor-pointer text-xs text-slate-400 block group-hover:text-indigo-500">
                                        {bulkProblemFiles.size > 0 ? `✅ ${bulkProblemFiles.size}개 파일 준비됨` : "클릭하여 폴더 선택"}
                                    </label>
                                </div>
                                <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-white transition-all cursor-pointer group">
                                    <label className="block font-bold text-slate-600 mb-2 cursor-pointer group-hover:text-emerald-600">📁 해설 파일 폴더 (선택)</label>
                                    <input type="file" multiple {...{ webkitdirectory: "", directory: "" } as any} onChange={(e) => handleBulkFileChange(e, 'sol')} className="hidden" id="solFiles" />
                                    <label htmlFor="solFiles" className="cursor-pointer text-xs text-slate-400 block group-hover:text-emerald-500">
                                        {bulkSolutionFiles.size > 0 ? `✅ ${bulkSolutionFiles.size}개 파일 준비됨` : "클릭하여 폴더 선택"}
                                    </label>
                                </div>
                            </div>

                            <button onClick={analyzeData} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold text-lg hover:bg-indigo-700 shadow-lg hover:translate-y-[-2px] transition-all">
                                데이터 분석 및 검증하기
                            </button>
                        </div>
                    )}

                    {/* Step 2: Preview & Verify */}
                    {step === 2 && (
                        <div className="space-y-6">
                            <div className="flex justify-between items-center">
                                <h3 className="text-xl font-bold">📊 분석 결과 ({parsedItems.length}건)</h3>
                                <div className="flex gap-2">
                                    <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-sm font-bold">성공 가능: {parsedItems.filter(i => i.status === 'ready').length}</span>
                                    <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-sm font-bold">오류: {parsedItems.filter(i => i.status === 'error').length}</span>
                                </div>
                            </div>

                            <div className="max-h-96 overflow-y-auto border border-slate-200 rounded-xl">
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-slate-50 sticky top-0">
                                        <tr>
                                            <th className="p-3 font-bold text-slate-600">상태</th>
                                            <th className="p-3 font-bold text-slate-600">대학 / 년도</th>
                                            <th className="p-3 font-bold text-slate-600">유형</th>
                                            <th className="p-3 font-bold text-slate-600">파일명 / URL</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {parsedItems.map((item) => (
                                            <tr key={item.id} className={item.status === 'error' ? 'bg-red-50' : 'hover:bg-slate-50'}>
                                                <td className="p-3">
                                                    {item.status === 'ready' ? <span className="text-green-600 font-bold">✅ 준비</span> : <span className="text-red-500 font-bold">❌ 오류</span>}
                                                </td>
                                                <td className="p-3">
                                                    {item.university} {item.year}
                                                </td>
                                                <td className="p-3 text-slate-500">
                                                    {item.examType} / {item.problemType}
                                                </td>
                                                <td className="p-3 text-xs w-[40%] break-all">
                                                    {item.status === 'error' ? (
                                                        <span className="text-red-600 font-bold">{item.message}</span>
                                                    ) : (
                                                        item.pUrl ? <span className="text-blue-600">🔗 URL 모드</span> : <span className="text-slate-600">📄 {item.pFileName}</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex gap-4">
                                <button onClick={() => setStep(1)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200">
                                    뒤로 가기 (수정)
                                </button>
                                <button onClick={executeUpload} className="flex-[2] py-4 bg-indigo-600 text-white rounded-xl font-bold text-lg hover:bg-indigo-700 shadow-lg">
                                    🚀 {parsedItems.filter(i => i.status === 'ready').length}건 업로드 시작
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Step 3: Execution Progress */}
                    {step === 3 && (
                        <div className="space-y-8 text-center py-10">
                            <h3 className="text-2xl font-bold text-slate-800">업로드 진행 중...</h3>

                            {/* Simple Progress Bar */}
                            <div className="w-full bg-slate-100 rounded-full h-6 overflow-hidden">
                                <div
                                    className="bg-indigo-600 h-full transition-all duration-300 ease-out"
                                    style={{ width: `${(progress.total > 0 ? (progress.current / progress.total) * 100 : 0)}%` }}
                                />
                            </div>
                            <p className="text-slate-500 font-mono">
                                {progress.current} / {progress.total} 처리됨 (성공: {progress.success}, 실패: {progress.fail})
                            </p>

                            <div className="h-48 overflow-y-auto bg-slate-900 text-green-400 p-4 rounded-xl text-xs font-mono text-left space-y-1">
                                {logs.map((log, i) => <p key={i}>{log}</p>)}
                            </div>

                            {progress.current === progress.total && (
                                <div className="mt-6 animate-in zoom-in duration-300">
                                    <div className="p-4 bg-green-50 text-green-700 border border-green-200 rounded-xl mb-6">
                                        <h4 className="font-bold text-lg mb-1">🎉 작업이 완료되었습니다!</h4>
                                        <p>모든 데이터 처리가 끝났습니다.</p>
                                    </div>
                                    <div className="flex gap-4">
                                        <button onClick={resetBulk} className="flex-1 py-3 bg-slate-800 text-white rounded-xl font-bold">
                                            처음으로 돌아가기
                                        </button>
                                    </div>

                                    {resultCsv && (
                                        <div className="mt-8 text-left">
                                            <p className="font-bold text-slate-600 mb-2">▼ 결과 데이터 (엑셀 복사용)</p>
                                            <textarea className="w-full h-32 p-3 text-xs bg-slate-100 rounded-xl font-mono" readOnly value={resultCsv} onClick={e => e.currentTarget.select()} />
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                </div>
            )}
        </div>
    );
};

export const AdminContentManager = () => (
    <ErrorBoundary>
        <AdminContentManagerBase />
    </ErrorBoundary>
);
