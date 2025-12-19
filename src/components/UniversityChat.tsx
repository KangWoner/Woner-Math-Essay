import React, { useState, useEffect } from 'react';
import { Send, GraduationCap, Building2, Calendar, FileText, Loader2, Home } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { db, auth } from '../firebaseConfig';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';

// Static list from UniversityMaterials
const UNIVERSITY_LIST = [
    "연세대", "고려대", "한양대", "성균관대", "서강대", "중앙대", "경희대", "서울시립대",
    "이화여대", "건국대", "동국대", "홍익대", "아주대", "인하대", "서울과기대", "부산대",
    "경북대", "가천대", "가톨릭대", "세종대", "한국공학대", "한국기술교육대", "숙명여대",
    "숭실대", "단국대", "한국항공대", "덕성여대", "동덕여대", "성신여대", "서울여대",
    "한국외대", "광운대", "명지대", "상명대", "삼육대", "한성대", "서경대", "연세대(미래)"
].sort();

const YEAR_LIST = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'];

const UniversityChat: React.FC = () => {
    const [universities, setUniversities] = useState<string[]>([]);
    const [years, setYears] = useState<string[]>([]);
    const [uniData, setUniData] = useState<any[]>([]); // Store full data

    const [selectedUni, setSelectedUni] = useState<string>('');
    const [selectedYear, setSelectedYear] = useState<string>('');
    const [messages, setMessages] = useState<{ role: 'user' | 'ai'; content: string; sources?: any[] }[]>([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isServerConnected, setIsServerConnected] = useState<boolean | null>(null);
    const navigate = useNavigate();

    // Check Auth
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (!user) {
                alert("로그인이 필요한 서비스입니다.");
                navigate('/');
            }
        });
        return () => unsubscribe();
    }, [navigate]);

    // Initial Load: Fetch Universities from Firestore
    useEffect(() => {
        const fetchUniData = async () => {
            try {
                // Fetch from 'universities' collection (created by Admin 'Sync' feature)
                const q = query(collection(db, 'universities'), orderBy('name'));
                const querySnapshot = await getDocs(q);

                const fetchedUnis: string[] = [];
                const fullData: any[] = [];

                querySnapshot.forEach((doc) => {
                    const data = doc.data();
                    fetchedUnis.push(data.name);
                    fullData.push(data);
                });

                if (fetchedUnis.length > 0) {
                    setUniversities(fetchedUnis);
                    setUniData(fullData);
                } else {
                    // Fallback if DB is empty
                    console.warn("Firestore empty, using fallback list.");
                    setUniversities(UNIVERSITY_LIST);
                }
            } catch (error) {
                console.error("Error fetching university list:", error);
                setUniversities(UNIVERSITY_LIST); // Fallback
            }
        };
        fetchUniData();
    }, []);

    // Update Years when University changes
    useEffect(() => {
        if (selectedUni) {
            const currentUni = uniData.find(u => u.name === selectedUni);
            if (currentUni && currentUni.availableYears) {
                setYears(currentUni.availableYears);
            } else {
                setYears(YEAR_LIST); // Fallback
            }
            // Reset year selection if current selection is invalid
            if (selectedYear && currentUni && !currentUni.availableYears?.includes(selectedYear)) {
                setSelectedYear('');
            }
        }
    }, [selectedUni, uniData]);

    // Check Server Connection
    useEffect(() => {
        const checkServer = async () => {
            try {
                // Use relative path '/api/chat' to test Proxy + Server
                const res = await fetch('/api/chat', {
                    method: 'OPTIONS'
                });

                // [Crucial] Check if we got the React App (HTML) back instead of the API
                const contentType = res.headers.get("content-type");
                if (contentType && contentType.includes("text/html")) {
                    console.warn("Server check returned HTML. Proxy might be inactive.");
                    setIsServerConnected(false);
                    return;
                }

                if (res.ok) {
                    setIsServerConnected(true);
                } else {
                    setIsServerConnected(false);
                }
            } catch (e) {
                console.error("Server check failed:", e);
                setIsServerConnected(false);
            }
        };
        checkServer();
        // Poll every 10 seconds
        const interval = setInterval(checkServer, 10000);
        return () => clearInterval(interval);
    }, []);

    const handleSend = async () => {
        if (!input.trim() || !selectedUni || !selectedYear) return;

        const userMessage = input;
        setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
        setInput('');
        setIsLoading(true);

        try {
            // Use Relative Path '/api/chat' to rely on Vite Proxy
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: userMessage,
                    university: selectedUni,
                    year: selectedYear
                })
            });

            // Check content type to catch "HTML response" (Proxy Error)
            const contentType = response.headers.get("content-type");
            if (contentType && contentType.includes("text/html")) {
                throw new Error("Server Error: Received HTML instead of JSON. (Proxy might be misconfigured or server not running)");
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Search failed on server');
            }

            setMessages(prev => [...prev, {
                role: 'ai',
                content: data.answer,
                sources: data.sources
            }]);

        } catch (error: any) {
            console.error(error);
            setMessages(prev => [...prev, {
                role: 'ai',
                content: `⚠️ 오류가 발생했습니다.\n\n상세 내용: ${error.message}\n\n[해결 방법]\n1. 'run_server.bat'이 실행 중인지 확인하세요.\n2. 페이지를 새로고침 해보세요.`
            }]);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="flex flex-col md:flex-row h-[calc(100vh-64px)] max-w-7xl mx-auto p-4 gap-6 bg-slate-50">

            {/* Sidebar / Configuration */}
            <div className="w-full md:w-96 bg-white p-6 rounded-3xl shadow-lg border border-indigo-50 flex-shrink-0 flex flex-col gap-6">
                <div className="flex items-center gap-3 text-indigo-700 mb-2">
                    <div className="p-3 bg-indigo-100 rounded-2xl">
                        <GraduationCap size={32} />
                    </div>
                    <div>
                        <h2 className="text-2xl font-black tracking-tight">대학별 입시 챗봇</h2>
                        <p className="text-sm font-medium text-indigo-400">AI Based Consultant</p>
                    </div>
                </div>

                <button
                    onClick={() => navigate('/')}
                    className="w-full p-4 bg-white border-2 border-slate-200 text-slate-600 font-bold rounded-2xl hover:bg-slate-50 hover:border-slate-300 transition-all flex items-center justify-center gap-2"
                >
                    <Home size={20} /> 메인으로 돌아가기
                </button>

                <div className="space-y-8 flex-1">
                    <div className="space-y-3">
                        <label className="text-lg font-bold text-slate-700 flex items-center gap-2">
                            <Building2 size={20} className="text-indigo-500" />
                            대학교 선택
                        </label>
                        <div className="relative">
                            <select
                                className="w-full p-4 pl-4 pr-10 text-lg font-bold text-slate-700 border-2 border-slate-200 rounded-2xl focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 transition-all outline-none appearance-none bg-white cursor-pointer hover:border-indigo-300"
                                value={selectedUni}
                                onChange={(e) => setSelectedUni(e.target.value)}
                            >
                                <option value="">학교를 선택해주세요</option>
                                {universities.map(uni => (
                                    <option key={uni} value={uni}>{uni}</option>
                                ))}
                            </select>
                            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-3">
                        <label className="text-lg font-bold text-slate-700 flex items-center gap-2">
                            <Calendar size={20} className="text-indigo-500" />
                            학년도 선택
                        </label>
                        <div className="relative">
                            <select
                                className="w-full p-4 pl-4 pr-10 text-lg font-bold text-slate-700 border-2 border-slate-200 rounded-2xl focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 transition-all outline-none appearance-none bg-white cursor-pointer hover:border-indigo-300"
                                value={selectedYear}
                                onChange={(e) => setSelectedYear(e.target.value)}
                                disabled={!selectedUni}
                            >
                                <option value="">연도를 선택해주세요</option>
                                {years.map(year => (
                                    <option key={year} value={year}>{year}학년도</option>
                                ))}
                            </select>
                            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                            </div>
                        </div>
                    </div>

                    <div className="p-5 bg-indigo-50 rounded-2xl text-base text-indigo-900 leading-relaxed border border-indigo-100">
                        <p className="font-bold mb-2 flex items-center gap-2">💡 사용 팁</p>
                        <p className="opacity-90">
                            선택하신 대학의 <strong>'선행학습 영향평가 보고서'</strong>를 분석하여 답변해드립니다.
                            <br /><br />
                            "2025학년도 논술 전형의 주요 변경사항은?"<br />
                            "자연계열 기출문제 출제 경향은?"
                        </p>
                    </div>

                    {/* Server Status Indicator */}
                    <div className={`p-4 rounded-xl text-xs font-bold flex items-center gap-2 border ${isServerConnected ? 'bg-green-50 text-green-700 border-green-100' :
                        isServerConnected === false ? 'bg-red-50 text-red-700 border-red-100' : 'bg-slate-50 text-slate-500 border-slate-100'
                        }`}>
                        <div className={`w-2.5 h-2.5 rounded-full ${isServerConnected ? 'bg-green-500' :
                            isServerConnected === false ? 'bg-red-500 animate-pulse' : 'bg-slate-300'
                            }`}></div>
                        {isServerConnected ? "AI 서버 연결됨 (준비 완료)" :
                            isServerConnected === false ? "AI 서버 연결 끊김 (run_server.bat 실행 필요)" : "서버 연결 확인 중..."}
                    </div>
                </div>
            </div>

            {/* Chat Area */}
            <div className="flex-1 bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-200 flex flex-col overflow-hidden relative">
                {/* Header (Mobile only or decorative) */}
                <div className="p-4 border-b border-slate-100 bg-white/80 backdrop-blur-md sticky top-0 z-10 flex items-center justify-between">
                    <span className="font-bold text-slate-500 text-sm">
                        {selectedUni ? `${selectedUni} ${selectedYear ? selectedYear + '학년도' : ''} AI 분석` : '조건을 선택해주세요'}
                    </span>
                    <span className="px-2 py-1 bg-green-100 text-green-700 text-xs font-bold rounded-full flex items-center gap-1">
                        <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" /> Live
                    </span>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/30 scroll-smooth">
                    {messages.length === 0 && (
                        <div className="text-center text-slate-400 mt-32 flex flex-col items-center animate-in fade-in zoom-in-95 duration-500">
                            <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center mb-6 text-indigo-300">
                                <GraduationCap size={40} />
                            </div>
                            <h3 className="text-xl font-bold text-slate-600 mb-2">안녕하세요! 무엇을 도와드릴까요?</h3>
                            <p className="text-slate-400 max-w-sm">좌측에서 학교와 연도를 선택하신 후,<br />입시 관련 궁금한 점을 자유롭게 물어보세요.</p>
                        </div>
                    )}

                    {messages.map((msg, idx) => (
                        <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in slide-in-from-bottom-2 duration-300`}>
                            <div className={`max-w-[85%] rounded-3xl p-5 shadow-sm ${msg.role === 'user'
                                ? 'bg-indigo-600 text-white rounded-tr-none text-base font-medium leading-relaxed'
                                : 'bg-white border border-slate-100 text-slate-800 rounded-tl-none text-base leading-relaxed' // Increased text size
                                }`}>
                                <div className="whitespace-pre-wrap">{msg.content}</div>

                                {msg.sources && msg.sources.length > 0 && (
                                    <div className="mt-5 pt-4 border-t border-slate-100">
                                        <p className="text-xs font-bold text-slate-400 mb-3 flex items-center gap-1 uppercase tracking-wider">
                                            <FileText size={12} /> Reference Sources
                                        </p>
                                        <div className="space-y-2">
                                            {msg.sources.map((src, i) => (
                                                <a
                                                    key={i}
                                                    href={src.link}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 hover:bg-indigo-50 transition-colors group"
                                                >
                                                    <span className="w-5 h-5 bg-white rounded flex items-center justify-center text-xs font-bold text-slate-400 group-hover:text-indigo-500 shadow-sm border border-slate-100">{i + 1}</span>
                                                    <span className="text-sm text-slate-600 group-hover:text-indigo-700 truncate underline-offset-2 group-hover:underline">
                                                        {src.title || '관련 문서 확인하기'}
                                                    </span>
                                                </a>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                    {isLoading && (
                        <div className="flex justify-start">
                            <div className="bg-white border border-slate-100 rounded-3xl rounded-tl-none p-5 shadow-sm flex items-center gap-3">
                                <Loader2 className="animate-spin text-indigo-500" />
                                <span className="text-slate-500 font-medium animate-pulse">답변을 생성하고 있습니다...</span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Chat Input Area - Enhanced Design */}
                <div className="p-5 bg-white border-t border-slate-100 z-20">
                    <div className="relative shadow-xl shadow-slate-200/60 rounded-2xl flex items-center bg-white border-2 border-transparent focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-100 transition-all">
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                            placeholder={!selectedUni ? "먼저 대학교를 선택해주세요" : "입시 요강, 출제 경향 등 궁금한 점을 입력하세요..."}
                            disabled={!selectedUni || isLoading}
                            className="flex-1 p-4 pl-6 bg-transparent text-lg text-slate-800 placeholder-slate-400 outline-none disabled:bg-slate-50 disabled:text-slate-400 rounded-l-2xl h-[64px]"
                        />
                        <button
                            onClick={handleSend}
                            disabled={!selectedUni || !input.trim() || isLoading}
                            className="p-3 pr-4"
                        >
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${!selectedUni || !input.trim() || isLoading
                                ? 'bg-slate-100 text-slate-400'
                                : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-300 transform hover:scale-105 active:scale-95'
                                }`}>
                                <Send size={20} className={isLoading ? 'opacity-0' : 'opacity-100'} />
                                {isLoading && <Loader2 size={20} className="absolute animate-spin" />}
                            </div>
                        </button>
                    </div>
                    <div className="text-right mt-2 text-xs text-slate-400 font-medium px-2">
                        Enter를 눌러 전송 • Shift + Enter로 줄바꿈
                    </div>
                </div>
            </div>
        </div>
    );
};

export default UniversityChat;
