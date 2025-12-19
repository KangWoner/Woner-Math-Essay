import React, { useState } from 'react';
import { BookOpen, PenTool, TrendingUp, CheckCircle, ArrowRight, Search, CreditCard, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PaymentCheckout } from './PaymentCheckout';
import { AiGrading } from './AiGrading';
import { LoginModal } from './LoginModal';
import { auth, db } from '../firebaseConfig';
import { doc, increment, setDoc, serverTimestamp } from 'firebase/firestore';
import { onAuthStateChanged, signOut } from 'firebase/auth';

export const LandingPage: React.FC = () => {
    // Payment Modal State
    const [isPaymentOpen, setIsPaymentOpen] = useState(false);
    // AI Grading Modal State
    const [isAiGradingOpen, setIsAiGradingOpen] = useState(false);
    // Login Modal State
    const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

    const [user, setUser] = useState<any>(null);
    const [targetUniversity, setTargetUniversity] = useState("연세대");
    const navigate = useNavigate();

    React.useEffect(() => {
        return onAuthStateChanged(auth, u => setUser(u));
    }, []);

    const handlePaymentSuccess = async () => {
        if (!user) {
            setIsLoginModalOpen(true);
            return;
        }

        try {
            const userRef = doc(db, 'users', user.uid);
            await setDoc(userRef, {
                tokens: increment(100), // Add 100 Tokens (Mock)
                email: user.email,
                lastPayment: serverTimestamp()
            }, { merge: true });

            alert(`🎉 [테스트] 결제 성공!\n100 토큰이 충전되었습니다.\n(현재 계정: ${user.email})`);
            setIsPaymentOpen(false);
        } catch (e: any) {
            console.error(e);
            alert("충전 실패: " + e.message);
        }
    };

    return (
        <div className="min-h-screen bg-white font-sans text-slate-900 selection:bg-indigo-100 selection:text-indigo-900">
            {/* Payment Modal */}
            {isPaymentOpen && (
                <PaymentCheckout
                    orderName="Woner샘 수리논술 프리패스 (1개월)"
                    price={50000}
                    onCancel={() => setIsPaymentOpen(false)}
                    onSuccess={handlePaymentSuccess}
                />
            )}

            {/* AI Grading Modal */}
            {isAiGradingOpen && (
                <AiGrading onClose={() => setIsAiGradingOpen(false)} />
            )}

            {/* Login Modal */}
            {isLoginModalOpen && (
                <LoginModal onClose={() => setIsLoginModalOpen(false)} />
            )}

            {/* Navbar - Enlarged for "5x" request */}
            <nav className="fixed w-full z-50 bg-white/90 backdrop-blur-md border-b border-slate-100 py-6">
                <div className="max-w-[95%] mx-auto px-8 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center shadow-md shadow-indigo-200">
                            <BookOpen className="text-white" size={24} />
                        </div>
                        <span className="font-extrabold text-2xl tracking-tight">Woner샘 <span className="text-indigo-600">수리논술</span></span>
                    </div>
                    <div className="flex gap-6 items-center">
                        <button
                            onClick={() => user ? setIsAiGradingOpen(true) : setIsLoginModalOpen(true)}
                            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-violet-500 to-indigo-500 text-white font-bold rounded-full text-sm hover:opacity-90 transition-all shadow-md animate-pulse"
                        >
                            <Sparkles size={16} /> AI 채점 체험
                        </button>
                        <button
                            onClick={() => user ? navigate('/chat') : setIsLoginModalOpen(true)}
                            className="flex items-center gap-2 px-5 py-2.5 bg-indigo-50 text-indigo-700 font-bold rounded-full text-sm hover:bg-indigo-100 transition-all border border-indigo-200"
                        >
                            <Sparkles size={16} /> 대학별 입시 챗봇
                        </button>
                        <button
                            onClick={() => user ? navigate('/materials') : setIsLoginModalOpen(true)}
                            className="flex items-center gap-2 px-5 py-2.5 bg-white text-slate-600 font-bold rounded-full text-sm hover:bg-slate-50 transition-all border border-slate-200"
                        >
                            <BookOpen size={16} /> 기출 자료실
                        </button>
                        <button
                            onClick={() => user ? setIsPaymentOpen(true) : setIsLoginModalOpen(true)}
                            className="flex items-center gap-2 px-5 py-2.5 bg-indigo-50 text-indigo-700 font-bold rounded-full text-sm hover:bg-indigo-100 transition-all border border-indigo-200"
                        >
                            <CreditCard size={16} /> 프리패스 구매
                        </button>

                        {/* Login / User Profile Button */}
                        {user ? (
                            <div className="flex items-center gap-3 px-5 py-2 bg-white border border-indigo-200 rounded-full shadow-sm hover:bg-indigo-50 transition-all cursor-default">
                                <div className="w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 font-bold border border-indigo-200 text-xs">
                                    {user.displayName ? user.displayName[0] : 'U'}
                                </div>
                                <div className="flex flex-col justify-center">
                                    <span className="font-bold text-slate-700 text-sm leading-none">
                                        {user.displayName || '학생'}님
                                    </span>
                                    <button
                                        onClick={() => {
                                            signOut(auth);
                                            alert("로그아웃 되었습니다.");
                                            navigate('/');
                                        }}
                                        className="text-[10px] text-slate-400 hover:text-indigo-600 text-left mt-0.5 font-medium transition-colors"
                                    >
                                        로그아웃
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                onClick={() => setIsLoginModalOpen(true)}
                                className="px-6 py-2.5 bg-slate-900 text-white font-bold rounded-full text-sm hover:bg-slate-800 transition-all hover:scale-105 shadow-md"
                            >
                                로그인
                            </button>
                        )}
                    </div>
                </div>
            </nav>

            {/* Hero Section - Padding adjusted for large header */}
            <section className="pt-32 pb-16 px-4 bg-gradient-to-b from-indigo-50/50 to-white">
                <div className="max-w-5xl mx-auto text-center">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-indigo-100 text-indigo-700 rounded-full text-sm font-bold mb-6 animate-fade-in border border-indigo-200">
                        <span className="w-2 h-2 bg-indigo-600 rounded-full animate-pulse"></span>
                        2026학년도
                        <input
                            type="text"
                            value={targetUniversity}
                            onChange={(e) => setTargetUniversity(e.target.value)}
                            className="bg-transparent border-b-2 border-indigo-500 text-indigo-800 outline-none w-24 text-center focus:border-indigo-700 transition-colors placeholder-indigo-300"
                            placeholder="대학 입력"
                        />
                        수리논술 완벽 대비
                    </div>
                    <h1 className="text-4xl md:text-6xl font-black mb-6 leading-tight tracking-tight text-slate-900">
                        최상위권 도약,<br />
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-violet-600">{targetUniversity} 합격</span>의 꿈을 현실로.
                    </h1>
                    <p className="text-lg text-slate-600 mb-8 max-w-2xl mx-auto leading-relaxed">
                        논리적 비약은 곧 감점입니다. <br className="md:hidden" />
                        <span className="font-bold text-slate-900">"완벽한 증명 서술"</span>을 체계적으로 훈련받으세요.<br />
                        Woner샘의 노하우가 담긴 <span className="border-b-2 border-indigo-200 font-bold">{targetUniversity} 전용 교재</span>를 만나보세요.
                    </p>

                    <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                        <button
                            onClick={() => user ? setIsPaymentOpen(true) : setIsLoginModalOpen(true)}
                            className="w-full sm:w-auto px-8 py-4 bg-indigo-600 text-white font-bold text-lg rounded-2xl hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-200 hover:shadow-indigo-300 transform hover:-translate-y-1 flex items-center justify-center gap-2"
                        >
                            프리패스 신청하기 <ArrowRight size={20} />
                        </button>
                        <button className="w-full sm:w-auto px-8 py-4 bg-white border-2 border-slate-200 text-slate-700 font-bold text-lg rounded-2xl hover:bg-slate-50 hover:border-slate-300 transition-all">
                            커리큘럼 보기
                        </button>
                    </div>

                    <div className="mt-16 flex flex-wrap justify-center gap-4 text-sm font-bold text-slate-400">
                        <div className="flex items-center gap-1.5 px-4 py-2 bg-slate-50 rounded-lg">
                            <CheckCircle size={16} className="text-emerald-500" /> {targetUniversity}/상위권대
                        </div>
                        <div className="flex items-center gap-1.5 px-4 py-2 bg-slate-50 rounded-lg">
                            <CheckCircle size={16} className="text-emerald-500" /> 교과서 연계율 100%
                        </div>
                        <div className="flex items-center gap-1.5 px-4 py-2 bg-slate-50 rounded-lg">
                            <CheckCircle size={16} className="text-emerald-500" /> AI 자동 채점
                        </div>
                    </div>
                </div>
            </section>

            {/* Feature 1: The Book */}
            <section className="py-24 bg-white">
                <div className="max-w-6xl mx-auto px-4">
                    <div className="grid md:grid-cols-2 gap-16 items-center">
                        <div className="order-2 md:order-1 relative">
                            <div className="absolute -inset-4 bg-gradient-to-tr from-indigo-100 to-violet-100 rounded-[2rem] rotate-2"></div>
                            <div className="relative bg-white border border-slate-200 rounded-3xl p-8 shadow-xl">
                                {/* Book Mockup UI */}
                                <div className="space-y-4">
                                    <div className="h-4 w-1/3 bg-slate-100 rounded mb-6"></div>
                                    <div className="space-y-2">
                                        <div className="h-2 w-full bg-slate-100 rounded"></div>
                                        <div className="h-2 w-5/6 bg-slate-100 rounded"></div>
                                        <div className="h-2 w-4/6 bg-slate-100 rounded"></div>
                                    </div>
                                    <div className="p-4 bg-indigo-50 rounded-xl border border-indigo-100 mt-6">
                                        <p className="text-indigo-900 font-bold text-sm mb-2">💡 Woner샘의 풀이 Tip</p>
                                        <p className="text-indigo-700 text-xs leading-relaxed">
                                            이 문제에서는 '중간값 정리'를 명시하지 않으면 2점이 감점됩니다. 반드시 구간 [a,b] 연속 조건을 먼저 서술하세요.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className="order-1 md:order-2">
                            <div className="w-12 h-12 bg-indigo-100 rounded-xl flex items-center justify-center text-indigo-600 mb-6">
                                <BookOpen size={24} />
                            </div>
                            <h2 className="text-3xl md:text-4xl font-black mb-6 leading-tigher">
                                듣기만 하는 강의는 잊으세요.<br />
                                <span className="text-indigo-600">"직접 체험하는 반응형 학습"</span>입니다.
                            </h2>
                            <p className="text-lg text-slate-500 mb-8 leading-relaxed">
                                종이책은 업데이트되지 않습니다. Woner샘의 온라인 교재는 매년 바뀌는 기출 트렌드에 맞춰 실시간으로 내용이 추가됩니다.<br /><br />
                                문제를 풀다가 막히면 바로 탭하세요. 관련 개념과 풀이 팁이 즉시 팝업됩니다.
                            </p>
                            <ul className="space-y-4">
                                <li className="flex items-center gap-3 font-bold text-slate-700">
                                    <div className="w-6 h-6 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 text-xs">1</div>
                                    교과서에서 출제된 논술 분석
                                </li>
                                <li className="flex items-center gap-3 font-bold text-slate-700">
                                    <div className="w-6 h-6 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 text-xs">2</div>
                                    답안 작성 필수 문구 템플릿 제공
                                </li>
                            </ul>
                        </div>
                    </div>
                </div>
            </section>

            {/* Feature 2: AI Grading */}
            <section className="py-24 bg-slate-50">
                <div className="max-w-6xl mx-auto px-4">
                    <div className="text-center mb-16">
                        <h2 className="text-3xl font-black mb-4">"나 혼자 공부해도 될까요?"</h2>
                        <p className="text-slate-500 text-lg">걱정 마세요. AI 조교가 답안을 1:1로 봐드립니다.</p>
                    </div>

                    <div className="grid md:grid-cols-3 gap-8">
                        <div className="bg-white p-8 rounded-3xl shadow-sm hover:shadow-xl transition-all duration-300 group">
                            <div className="mb-6 bg-slate-100 w-14 h-14 rounded-2xl flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors text-slate-600">
                                <PenTool size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-3 group-hover:text-indigo-600 transition-colors">사진만 찍으세요</h3>
                            <p className="text-slate-500 leading-relaxed text-sm">
                                연습장에 푼 답안을 스마트폰으로 찍어 올리면 끝입니다. 번거로운 타이핑은 필요 없습니다.
                            </p>
                        </div>
                        <div className="bg-white p-8 rounded-3xl shadow-sm hover:shadow-xl transition-all duration-300 group">
                            <div className="mb-6 bg-slate-100 w-14 h-14 rounded-2xl flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors text-slate-600">
                                <Search size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-3 group-hover:text-indigo-600 transition-colors">감점 요인 분석</h3>
                            <p className="text-slate-500 leading-relaxed text-sm">
                                "여기서 계산 실수가 있었네요.", "조건이 누락되었습니다." 채점 기준표에 입각해 정확히 지적합니다.
                            </p>
                        </div>
                        <div className="bg-white p-8 rounded-3xl shadow-sm hover:shadow-xl transition-all duration-300 group">
                            <div className="mb-6 bg-slate-100 w-14 h-14 rounded-2xl flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors text-slate-600">
                                <TrendingUp size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-3 group-hover:text-indigo-600 transition-colors">합격 확률 예측</h3>
                            <p className="text-slate-500 leading-relaxed text-sm">
                                나의 답안 점수를 바탕으로 연세대 등 목표 대학의 합격 가능성을 판독해드립니다.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="bg-slate-900 py-12 text-slate-400">
                <div className="max-w-6xl mx-auto px-4 text-center">
                    <p className="mb-4 text-white font-bold text-lg">Woner Teacher Math Essay</p>
                    <p className="text-sm">Copyright © 2026. All rights reserved.</p>
                    <Link to="/admin" className="text-xs text-slate-800 hover:text-slate-600 mt-4 inline-block transition-colors">Admin Access</Link>
                </div>
            </footer>
        </div>
    );
};
