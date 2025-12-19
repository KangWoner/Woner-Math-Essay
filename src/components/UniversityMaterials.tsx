import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Unlock, Download, FileText, GraduationCap, Check, Search, AlertCircle, Loader2, CheckCircle } from 'lucide-react';
import { auth, db } from '../firebaseConfig';
import { doc, getDoc, updateDoc, arrayUnion, increment, collection, getDocs, query, orderBy, where } from "firebase/firestore";
import type { UserProfile } from '../types';

interface MaterialFile {
    name: string;
    url: string;
    type: 'problem' | 'solution' | 'criteria' | 'etc';
}

interface UniversityYearData {
    year: string;
    files: MaterialFile[];
}

interface UniversityData {
    id: string; // University Name (e.g. "연세대")
    name: string;
    description: string;
    cost: number;
    logoColor?: string; // Optional, will be derived from getLogoColor
    years: UniversityYearData[];
}

export const UniversityMaterials = () => {
    const navigate = useNavigate();
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [selectedUnivId, setSelectedUnivId] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    // Dynamic Data State
    const [universities, setUniversities] = useState<UniversityData[]>([]);
    const [isFetchingList, setIsFetchingList] = useState(true);
    const [universityDetails, setUniversityDetails] = useState<UniversityData | null>(null);
    const [isFetchingDetails, setIsFetchingDetails] = useState(false);

    // Fetch User Profile
    const fetchProfile = async () => {
        if (auth.currentUser) {
            const docRef = doc(db, "users", auth.currentUser.uid);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                setUserProfile(docSnap.data() as UserProfile);
            }
        }
    };

    // 1. Fetch University List (Left Sidebar)
    const fetchUniversities = async () => {
        setIsFetchingList(true);
        try {
            const q = query(collection(db, 'universities'), orderBy('problemCount', 'desc'));
            const querySnapshot = await getDocs(q);

            const list: UniversityData[] = [];
            querySnapshot.forEach(doc => {
                const data = doc.data();
                // Merge with static metadata for styling
                const staticMeta = STATIC_UNIV_METADATA[data.name] || {};

                list.push({
                    id: data.name, // Use name as ID
                    name: data.name,
                    description: staticMeta.description || "수리논술 기출문제",
                    cost: staticMeta.cost || 30, // Default cost
                    logoColor: getLogoColor(data.name),
                    years: [] // Populated on select
                });
            });

            setUniversities(list);
        } catch (error) {
            console.error("Error fetching universities:", error);
        } finally {
            setIsFetchingList(false);
        }
    };

    // 2. Fetch Details on Select
    const handleSelectUniversity = async (uniId: string) => {
        setSelectedUnivId(uniId);
        setIsFetchingDetails(true);
        setUniversityDetails(null); // Reset prev details

        try {
            const targetUni = universities.find(u => u.id === uniId);
            if (!targetUni) return;

            // Query Problems for this Uni
            const q = query(
                collection(db, 'textbook_problems'),
                where('university', '==', uniId) // assuming 'university' field matches ID (Name)
            );
            const querySnapshot = await getDocs(q);

            const yearsMap: Record<string, MaterialFile[]> = {};

            querySnapshot.forEach(doc => {
                const data = doc.data();
                const year = data.examYear || "기타";

                if (!yearsMap[year]) yearsMap[year] = [];

                // Format Name: [문제] 기출 자연(약학과)
                const labelSuffix = `${data.examType || ''} ${data.problemType || ''}`.trim();

                if (data.problemImageUrl) {
                    yearsMap[year].push({
                        name: `[문제] ${labelSuffix}`,
                        url: data.problemImageUrl,
                        type: 'problem'
                    });
                }
                if (data.solutionImageUrl) {
                    yearsMap[year].push({
                        name: `[해설] ${labelSuffix}`,
                        url: data.solutionImageUrl,
                        type: 'solution'
                    });
                }
            });

            // Convert map to array
            const yearsData: UniversityYearData[] = Object.keys(yearsMap).map(year => ({
                year,
                files: yearsMap[year].sort((a, b) => a.name.localeCompare(b.name))
            })).sort((a, b) => Number(b.year) - Number(a.year));

            setUniversityDetails({
                ...targetUni,
                years: yearsData
            });

        } catch (e) {
            console.error(e);
        } finally {
            setIsFetchingDetails(false);
        }
    };

    useEffect(() => {
        fetchProfile();
        fetchUniversities();
    }, []);

    const selectedUniv = universities.find(u => u.id === selectedUnivId);
    // Use universityDetails if available, otherwise fallback to basic data


    const isUnlocked = selectedUnivId ? userProfile?.unlockedUniversities?.includes(selectedUnivId) : false;

    const handleUnlock = async () => {
        if (!selectedUniv || !auth.currentUser || !userProfile) return;

        if ((userProfile.tokens || 0) < selectedUniv.cost) {
            alert(`크레딧이 부족합니다. (필요: ${selectedUniv.cost}, 보유: ${userProfile.tokens || 0})`);
            return;
        }

        if (confirm(`${selectedUniv.name} 자료 열람 권한을 ${selectedUniv.cost} 크레딧으로 구매하시겠습니까?`)) {
            setIsLoading(true);
            try {
                const userRef = doc(db, "users", auth.currentUser.uid);
                await updateDoc(userRef, {
                    tokens: increment(-selectedUniv.cost),
                    unlockedUniversities: arrayUnion(selectedUniv.id)
                });
                await fetchProfile(); // Refresh
                alert(`${selectedUniv.name} 자료가 잠금 해제되었습니다.`);
            } catch (error) {
                console.error("Unlock failed", error);
                alert("구매 중 오류가 발생했습니다.");
            } finally {
                setIsLoading(false);
            }
        }
    };

    const handleDownload = (url: string) => {
        window.open(url, '_blank');
    };

    if (isFetchingList) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
                <Loader2 className="animate-spin text-indigo-600" size={48} />
                <span className="ml-4 font-bold text-slate-600">자료실 로딩 중...</span>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 p-6">
            <div className="max-w-6xl mx-auto">
                <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
                            <GraduationCap size={28} />
                        </div>
                        <div>
                            <h1 className="text-2xl font-black text-slate-900">대학별 기출 자료실</h1>
                            <p className="text-slate-500 font-medium">실시간으로 업데이트되는 기출문제 DB</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => navigate('/')}
                            className="bg-white text-slate-600 px-4 py-2 rounded-xl text-sm font-bold border border-slate-200 hover:bg-slate-50 transition-colors shadow-sm"
                        >
                            🏠 메인으로
                        </button>
                        <button
                            onClick={async () => {
                                if (!auth.currentUser) return alert("로그인이 필요합니다.");
                                if (!confirm("테스트용 100 크레딧을 충전하시겠습니까?")) return;
                                try {
                                    await updateDoc(doc(db, "users", auth.currentUser.uid), {
                                        tokens: increment(100)
                                    });
                                    await fetchProfile();
                                    alert("충전 완료! (현재: " + ((userProfile?.tokens || 0) + 100) + ")");
                                } catch (e) {
                                    alert("오류 발생");
                                }
                            }}
                            className="bg-green-100 text-green-700 px-3 py-2 rounded-xl text-xs font-bold hover:bg-green-200 transition-colors"
                        >
                            🧪 실험판: 100C 무료
                        </button>
                        <div className="bg-white px-4 py-2 rounded-xl shadow-sm border border-slate-200 flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-500">내 크레딧:</span>
                            <span className="text-indigo-600 font-black">{userProfile?.tokens || 0} C</span>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* List Column */}
                    <div className="lg:col-span-1 space-y-4">
                        {universities.length === 0 ? (
                            <div className="text-center p-8 text-slate-400 bg-white rounded-2xl border border-slate-200">
                                <p>등록된 자료가 없습니다.</p>
                                <p className="text-xs mt-2">관리자 페이지에서 자료를 업로드해주세요.</p>
                            </div>
                        ) : (
                            universities.map((univ) => {
                                const isPurchased = userProfile?.unlockedUniversities?.includes(univ.id);
                                return (
                                    <button
                                        key={univ.id}
                                        onClick={() => handleSelectUniversity(univ.id)}
                                        className={`w-full text-left p-4 rounded-2xl transition-all border-2 relative overflow-hidden group
                                            ${selectedUnivId === univ.id
                                                ? 'bg-white border-indigo-600 shadow-xl shadow-indigo-100 scale-[1.02]'
                                                : 'bg-white border-transparent hover:border-slate-200 hover:shadow-lg'
                                            }
                                        `}
                                    >
                                        <div className="flex items-center gap-4 relative z-10">
                                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-lg shadow-sm ${univ.logoColor || getLogoColor(univ.name)}`}>
                                                {univ.name[0]}
                                            </div>
                                            <div className="flex-1">
                                                <h3 className={`font-bold text-lg ${selectedUnivId === univ.id ? 'text-indigo-900' : 'text-slate-700'}`}>
                                                    {univ.name}
                                                </h3>
                                                <p className="text-xs text-slate-400 font-medium truncate">{univ.description}</p>
                                            </div>
                                            {isPurchased ? (
                                                <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center text-green-600">
                                                    <Unlock size={16} />
                                                </div>
                                            ) : (
                                                <div className="w-8 h-8 bg-slate-100 rounded-full flex items-center justify-center text-slate-400 group-hover:bg-slate-200">
                                                    <Lock size={16} />
                                                </div>
                                            )}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>

                    {/* Detail Column */}
                    <div className="lg:col-span-2">
                        {isFetchingDetails ? (
                            <div className="h-full flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-3xl p-12">
                                <Loader2 className="animate-spin text-indigo-500 mb-4" size={32} />
                                <p className="font-bold">문제 목록을 불러오는 중...</p>
                            </div>
                        ) : selectedUnivId && universityDetails ? (
                            <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/50 overflow-hidden border border-slate-100 min-h-[600px] flex flex-col">
                                {/* Header Image/Info */}
                                <div className={`h-48 ${universityDetails.logoColor || getLogoColor(universityDetails.name)} p-8 flex flex-col justify-end text-white relative overflow-hidden`}>
                                    <div className="absolute top-0 right-0 p-32 bg-white/10 rounded-full -mr-16 -mt-16 blur-2xl"></div>
                                    <h2 className="text-3xl font-black relative z-10 mb-2">{universityDetails.name}</h2>
                                    <p className="text-white/80 font-medium relative z-10">{universityDetails.description}</p>
                                </div>

                                {/* Content Body */}
                                <div className="p-8 flex-1 flex flex-col">
                                    {isUnlocked ? (
                                        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                                            <div className="flex items-center gap-2 text-green-600 font-bold bg-green-50 px-4 py-2 rounded-lg w-fit">
                                                <Check size={18} /> 자료 열람 가능 (잠금 해제됨)
                                            </div>

                                            <div className="space-y-6">
                                                {universityDetails.years.length === 0 ? (
                                                    <div className="text-center py-10 text-slate-400">
                                                        등록된 문제가 없습니다.
                                                    </div>
                                                ) : (
                                                    universityDetails.years.map((year, idx) => (
                                                        <div key={idx} className="border border-slate-100 rounded-2xl p-6 hover:shadow-md transition-shadow">
                                                            <h4 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                                                                <div className="w-2 h-6 bg-indigo-500 rounded-full"></div>
                                                                {year.year}학년도
                                                            </h4>
                                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                                {year.files.map((file, fIdx) => (
                                                                    <button
                                                                        key={fIdx}
                                                                        onClick={() => handleDownload(file.url)}
                                                                        className="flex items-center gap-3 p-3 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-600 rounded-xl transition-colors text-slate-600 text-sm font-bold group border border-slate-100"
                                                                    >
                                                                        <div className="w-10 h-10 bg-white rounded-lg flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform text-indigo-500">
                                                                            {file.type === 'solution' ? <CheckCircle size={20} /> : <FileText size={20} />}
                                                                        </div>
                                                                        <div className="flex-1 text-left">
                                                                            <div className="text-xs text-slate-400 uppercase tracking-wider">{file.type}</div>
                                                                            <div className="truncate w-full">{file.name}</div>
                                                                        </div>
                                                                        <Download size={16} className="text-slate-300 group-hover:text-indigo-500" />
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6 p-8 animate-in zoom-in-95 duration-300">
                                            <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center text-slate-300 mb-4">
                                                <Lock size={48} />
                                            </div>
                                            <div>
                                                <h3 className="text-2xl font-bold text-slate-900 mb-2">자료실이 잠겨있습니다</h3>
                                                <p className="text-slate-500">
                                                    <strong>{universityDetails.name}</strong>의 기출문제와 해설을 확인하시려면<br />
                                                    잠금 해제가 필요합니다.
                                                </p>
                                            </div>

                                            <div className="py-8 w-full max-w-sm">
                                                <div className="flex justify-between items-center text-lg font-bold text-slate-800 mb-8">
                                                    <span>구매 가격</span>
                                                    <span className="text-3xl text-slate-900">{universityDetails.cost} <span className="text-base text-slate-400">Credit</span></span>
                                                </div>

                                                <button
                                                    onClick={handleUnlock}
                                                    disabled={isLoading}
                                                    className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl shadow-xl shadow-indigo-200 transition-all transform hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                                                >
                                                    {isLoading ? "처리 중..." : "지금 잠금 해제하기"}
                                                </button>

                                                {(userProfile?.tokens || 0) < universityDetails.cost && (
                                                    <p className="text-red-500 text-xs font-bold mt-4 flex items-center justify-center gap-1">
                                                        <AlertCircle size={14} /> 크레딧이 부족합니다
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-3xl p-12">
                                <Search size={48} className="mb-4 opacity-50" />
                                <p className="font-bold">좌측에서 대학을 선택해주세요</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

// --- Static Metadata Helpers ---
const STATIC_UNIV_METADATA: Record<string, Partial<UniversityData>> = {
    "연세대": { description: "수리논술의 정점. 기하와 벡터 필수.", cost: 50 },
    "연세대학교": { description: "수리논술의 정점. 기하와 벡터 필수.", cost: 50 },
    "연세(미래)": { description: "의예과 논술 유명. 수리+과학 통합형.", cost: 40 },
    "연세대학교(미래)": { description: "의예과 논술 유명. 수리+과학 통합형.", cost: 40 },
    "고려대": { description: "논술 부활. 서술형 강화 예상.", cost: 50 },
    "고려대학교": { description: "논술 부활. 서술형 강화 예상.", cost: 50 },
    "한양대": { description: "논술 100% 전형. 압도적인 수리력 요구.", cost: 45 },
    "한양대학교": { description: "논술 100% 전형. 압도적인 수리력 요구.", cost: 45 },
    "성균관대": { description: "수학1,2 + 미적분 중심. 문항 쪼개기 특징.", cost: 45 },
    "성균관대학교": { description: "수학1,2 + 미적분 중심. 문항 쪼개기 특징.", cost: 45 },
    "서강대": { description: "문항 수 적음. 깊이 있는 서술 요구.", cost: 45 },
    "서강대학교": { description: "문항 수 적음. 깊이 있는 서술 요구.", cost: 45 },
    "중앙대": { description: "과학논술 폐지(2025~). 수리논술 3문항.", cost: 40 },
    "중앙대학교": { description: "과학논술 폐지(2025~). 수리논술 3문항.", cost: 40 },
    "경희대": { description: "의학계열 수리 중요. 증명 문제 다수.", cost: 40 },
    "경희대학교": { description: "의학계열 수리 중요. 증명 문제 다수.", cost: 40 },
    "서울시립대": { description: "미적분 위주. 계산력과 정확성 중요.", cost: 35 },
    "서울시립대학교": { description: "미적분 위주. 계산력과 정확성 중요.", cost: 35 },
    "이화여대": { description: "수리논술 100분. 단계별 문항.", cost: 35 },
    "이화여자대학교": { description: "수리논술 100분. 단계별 문항.", cost: 35 },
    "건국대": { description: "도형/기하 문제 출제 빈도 높음.", cost: 35 },
    "건국대학교": { description: "도형/기하 문제 출제 빈도 높음.", cost: 35 },
    "동국대": { description: "교과서 중심 출제. 풀이과정 중시.", cost: 30 },
    "동국대학교": { description: "교과서 중심 출제. 풀이과정 중시.", cost: 30 },
    "홍익대": { description: "수능 전 시행. 난이도 중간.", cost: 30 },
    "홍익대학교": { description: "수능 전 시행. 난이도 중간.", cost: 30 },
    "아주대": { description: "수리논술의 전통 강호. 소문항 다수.", cost: 35 },
    "아주대학교": { description: "수리논술의 전통 강호. 소문항 다수.", cost: 35 },
    "인하대": { description: "문항 수 많고 시간 부족. 난이도 상.", cost: 35 },
    "인하대학교": { description: "문항 수 많고 시간 부족. 난이도 상.", cost: 35 },
    "서울과기대": { description: "미적분, 확통 중심. 국립대.", cost: 30 },
    "부산대": { description: "거점국립대. 의약학 논술 시행.", cost: 30 },
    "부산대학교": { description: "거점국립대. 의약학 논술 시행.", cost: 30 },
    "경북대": { description: "AAT(약술형 아님). 서술형 논술.", cost: 30 },
    "경북대학교": { description: "AAT(약술형 아님). 서술형 논술.", cost: 30 },
    "가천대": { description: "약술형 논술 대표. EBS 연계 높음.", cost: 20 },
    "가천대학교": { description: "약술형 논술 대표. EBS 연계 높음.", cost: 20 },
    "가톨릭대": { description: "의예과 논술 유명. 자연계열 평이.", cost: 30 },
    "가톨릭대학교": { description: "의예과 논술 유명. 자연계열 평이.", cost: 30 },
    "세종대": { description: "미적분 심화. 계산량 많음.", cost: 30 },
    "세종대학교": { description: "미적분 심화. 계산량 많음.", cost: 30 },
};

function getLogoColor(name: string): string {
    if (name.includes("연세")) return "bg-blue-800";
    if (name.includes("고려")) return "bg-red-800";
    if (name.includes("한양")) return "bg-teal-700";
    if (name.includes("성균관")) return "bg-green-700";
    if (name.includes("서강")) return "bg-red-600";
    if (name.includes("중앙")) return "bg-blue-600";
    if (name.includes("경희")) return "bg-red-700";
    if (name.includes("서울시립")) return "bg-blue-900";
    if (name.includes("이화")) return "bg-green-800";
    if (name.includes("건국")) return "bg-green-600";
    if (name.includes("동국")) return "bg-orange-600";
    if (name.includes("홍익")) return "bg-blue-900";
    if (name.includes("아주")) return "bg-blue-500";
    if (name.includes("인하")) return "bg-blue-400";
    if (name.includes("서울과기")) return "bg-yellow-600";
    if (name.includes("부산")) return "bg-blue-700";
    if (name.includes("경북")) return "bg-red-500";
    if (name.includes("가천")) return "bg-blue-500";
    if (name.includes("가톨릭")) return "bg-blue-400";
    if (name.includes("세종")) return "bg-red-400";
    if (name.includes("한국공학")) return "bg-cyan-600";
    if (name.includes("한국기술")) return "bg-orange-500";
    if (name.includes("숙명")) return "bg-blue-700";
    if (name.includes("숭실")) return "bg-indigo-500";
    if (name.includes("단국")) return "bg-blue-600";
    if (name.includes("항공")) return "bg-blue-500";
    if (name.includes("덕성")) return "bg-pink-600";
    if (name.includes("동덕")) return "bg-red-400";
    if (name.includes("성신")) return "bg-purple-600";
    if (name.includes("서울여")) return "bg-orange-400";
    if (name.includes("한국외")) return "bg-teal-600";
    if (name.includes("광운")) return "bg-red-800";
    if (name.includes("명지")) return "bg-blue-700";
    if (name.includes("상명")) return "bg-green-600";
    if (name.includes("삼육")) return "bg-blue-400";
    if (name.includes("한성")) return "bg-blue-500";
    if (name.includes("서경")) return "bg-green-500";
    return "bg-slate-500";
}
