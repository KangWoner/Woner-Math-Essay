import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, googleProvider, db } from '../firebaseConfig';
import { onAuthStateChanged } from 'firebase/auth';

export const LoginPage: React.FC = () => {
    const [name, setName] = useState('');
    const [school, setSchool] = useState('');
    const [grade, setGrade] = useState('');
    const [isGradeOpen, setIsGradeOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const navigate = useNavigate();


    // Redirect if already logged in
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (user) {
                navigate('/home');
            }
        });
        return () => unsubscribe();
    }, [navigate]);

    // Helper to load Kakao SDK dynamically
    const loadKakaoSDK = () => {
        return new Promise<void>((resolve, reject) => {
            if (window.Kakao) {
                resolve();
                return;
            }
            const script = document.createElement("script");
            script.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js";
            script.async = true;
            script.onload = () => resolve();
            script.onerror = (err) => reject(err);
            document.head.appendChild(script);
        });
    };

    // Preload on mount
    useEffect(() => {
        loadKakaoSDK().catch(console.error);
    }, []);

    const handleGoogleLogin = async () => {
        if (!name || !school || !grade) {
            alert("이름, 학교, 학년 정보를 먼저 입력해주세요.");
            return;
        }

        try {
            setIsLoading(true);
            const result = await signInWithPopup(auth, googleProvider);
            const user = result.user;

            await setDoc(doc(db, 'users', user.uid), {
                uid: user.uid,
                email: user.email,
                displayName: user.displayName,
                userName: name,
                userSchool: school,
                userGrade: grade,
                lastLogin: serverTimestamp(),
                photoURL: user.photoURL
            }, { merge: true });

            navigate('/home');
        } catch (error: any) {
            console.error("Login Failed", error);
            if (error.code === 'auth/popup-closed-by-user') {
                return;
            }
            if (error.code === 'auth/cancelled-popup-request') {
                return;
            }
            alert("로그인 실패: " + (error.message || "알 수 없는 오류가 발생했습니다."));
        } finally {
            setIsLoading(false);
        }
    };

    const handleKakaoLogin = async () => {
        try {
            // Ensure SDK is loaded before trying to use it
            if (!window.Kakao) {
                await loadKakaoSDK();
            }

            if (!window.Kakao) {
                throw new Error("Kakao SDK failed to load.");
            }

            if (!window.Kakao.isInitialized()) {
                window.Kakao.init('YOUR_KAKAO_JAVASCRIPT_KEY');
            }

            window.Kakao.Auth.authorize({
                redirectUri: window.location.origin + '/oauth/callback/kakao',
            });
        } catch (error) {
            console.error("Kakao Login Error:", error);
            alert("카카오 SDK 로드 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
        }
    };

    return (
        <div className="min-h-screen bg-[#0d1117] flex flex-col items-center justify-center p-4 font-sans text-white">
            <div className="mb-20 text-center animate-fade-in">
                <div className="mx-auto w-32 h-32 bg-white rounded-full flex items-center justify-center mb-12">
                    <BookOpen size={64} className="text-[#0d1117]" />
                </div>
                <h1 className="text-7xl font-light tracking-tight text-white mb-6">Sign in to Woner Math</h1>
            </div>

            <div className="w-full max-w-[1000px] bg-[#161b22] border border-[#30363d] rounded-2xl p-16 shadow-2xl animate-scale-in">
                <div className="space-y-12">
                    <div className="space-y-4">
                        <label className="block text-4xl font-semibold text-white">Name</label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="w-full bg-[#0d1117] border border-[#30363d] rounded-xl px-10 py-8 text-5xl text-white focus:outline-none focus:border-[#2f81f7] focus:ring-1 focus:ring-[#2f81f7] transition-all placeholder:text-4xl"
                            placeholder="이름 입력"
                        />
                    </div>

                    <div className="space-y-4">
                        <label className="block text-4xl font-semibold text-white">School</label>
                        <input
                            type="text"
                            value={school}
                            onChange={(e) => setSchool(e.target.value)}
                            className="w-full bg-[#0d1117] border border-[#30363d] rounded-xl px-10 py-8 text-5xl text-white focus:outline-none focus:border-[#2f81f7] focus:ring-1 focus:ring-[#2f81f7] transition-all placeholder:text-4xl"
                            placeholder="학교 입력"
                        />
                    </div>

                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <label className="block text-4xl font-semibold text-white">Grade</label>
                        </div>
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setIsGradeOpen(!isGradeOpen)}
                                className="w-full bg-[#0d1117] border border-[#30363d] rounded-xl px-10 py-8 text-5xl text-white text-left focus:outline-none focus:border-[#2f81f7] focus:ring-1 focus:ring-[#2f81f7] transition-all flex justify-between items-center"
                            >
                                <span className={!grade ? "text-gray-400" : ""}>{grade || "학년 선택"}</span>
                                <span className="text-3xl">▼</span>
                            </button>

                            {isGradeOpen && (
                                <div className="absolute z-50 w-full mt-4 bg-[#161b22] border border-[#30363d] rounded-xl shadow-2xl overflow-hidden animate-fade-in">
                                    {["고1", "고2", "고3", "N수"].map((opt) => (
                                        <div
                                            key={opt}
                                            onClick={() => {
                                                setGrade(opt);
                                                setIsGradeOpen(false);
                                            }}
                                            className="px-10 py-8 text-5xl text-white hover:bg-[#1f6feb] cursor-pointer border-b border-[#30363d] last:border-0"
                                        >
                                            {opt}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <button
                        onClick={handleGoogleLogin}
                        disabled={isLoading}
                        className="w-full bg-[#238636] hover:bg-[#2ea043] text-white font-bold py-6 px-12 rounded-xl text-4xl transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed mt-12"
                    >
                        {isLoading ? 'Signing in...' : 'Sign in with Google'}
                    </button>

                    <div className="relative py-8">
                        <div className="absolute inset-0 flex items-center">
                            <div className="w-full border-t border-[#30363d]"></div>
                        </div>
                        <div className="relative flex justify-center text-2xl uppercase">
                            <span className="bg-[#161b22] px-6 text-[#8b949e]">or</span>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <button
                            onClick={handleKakaoLogin}
                            className="w-full bg-[#FEE500] hover:bg-[#FDD835] text-[#3c1e1e] font-bold py-6 px-12 rounded-xl text-4xl transition-colors shadow-md flex items-center justify-center gap-6 opacity-75"
                        >
                            카카오 로그인(설정중)
                        </button>
                        <p className="text-center text-xl text-[#8b949e]">(작업중입니다)</p>
                    </div>
                </div>
            </div>

            <div className="mt-20 p-10 border border-[#30363d] rounded-xl text-center max-w-[1000px] w-full">
                <p className="text-3xl text-[#8b949e]">
                    New to Woner Math? <a href="#" className="text-[#58a6ff] hover:underline">Create an account</a>
                </p>
            </div>

            <div className="mt-20 flex gap-12 text-3xl text-[#8b949e]">
                <a href="#" className="hover:text-[#58a6ff] hover:underline">Terms</a>
                <a href="#" className="hover:text-[#58a6ff] hover:underline">Privacy</a>
                <a href="#" className="hover:text-[#58a6ff] hover:underline">Security</a>
                <a href="#" className="hover:text-[#58a6ff] hover:underline">Contact Woner</a>
            </div>
        </div>
    );
};
