import React, { useState } from 'react';
import { X, Sparkles, MessageCircle } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, googleProvider, db } from '../firebaseConfig';

declare global {
    interface Window {
        Kakao: any;
    }
}

interface LoginModalProps {
    onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ onClose }) => {
    const [name, setName] = useState('');
    const [school, setSchool] = useState('');
    const [grade, setGrade] = useState('');
    const [isGradeOpen, setIsGradeOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(false);

    const handleGoogleLogin = async () => {
        if (!name || !school || !grade) {
            alert("이름, 학교, 학년을 모두 입력해주세요.");
            return;
        }

        try {
            setIsLoading(true);
            const result = await signInWithPopup(auth, googleProvider);
            const user = result.user;

            // Save user profile to Firestore
            await setDoc(doc(db, 'users', user.uid), {
                uid: user.uid,
                email: user.email,
                displayName: user.displayName, // Fallback if name input is weird, but we prioritize input
                userName: name,
                userSchool: school,
                userGrade: grade,
                lastLogin: serverTimestamp(),
                photoURL: user.photoURL
            }, { merge: true });

            alert(`환영합니다, ${name} 학생!`);
            onClose();
        } catch (error: any) {
            console.error("Login Failed", error);
            if (error.code === 'auth/popup-closed-by-user') {
                return; // User simply closed the popup, no need to alert
            }
            if (error.code === 'auth/cancelled-popup-request') {
                return; // Multiple popups, ignore
            }
            alert("로그인 실패: " + (error.message || "알 수 없는 오류가 발생했습니다."));
        } finally {
            setIsLoading(false);
        }
    };

    const handleKakaoLogin = () => {
        if (!window.Kakao) {
            alert("카카오 SDK가 로드되지 않았습니다. 잠시 후 다시 시도해주세요.");
            return;
        }

        if (!window.Kakao.isInitialized()) {
            window.Kakao.init('YOUR_KAKAO_JAVASCRIPT_KEY');
        }

        // Use Redirect Flow (Authorization Code)
        // This will redirect the user to Kakao Login Page (where QR code is available)
        window.Kakao.Auth.authorize({
            redirectUri: window.location.origin + '/oauth/callback/kakao',
        });
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in p-4">
            <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl animate-scale-in relative">
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 p-2 rounded-full hover:bg-slate-100 transition-colors text-slate-400 hover:text-slate-600"
                >
                    <X size={24} />
                </button>

                <div className="p-8 pb-6 text-center">
                    <div className="w-16 h-16 bg-indigo-100 rounded-2xl flex items-center justify-center mx-auto mb-6 text-indigo-600">
                        <Sparkles size={32} />
                    </div>
                    <h2 className="text-2xl font-black text-slate-800 mb-2">Woner샘 수리논술 시작하기</h2>
                    <p className="text-slate-500 text-sm">최상위권 합격을 위한 첫 걸음,<br />본인 확인을 위해 간단한 정보를 입력해주세요.</p>
                </div>

                <div className="px-8 pb-4 space-y-4">
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-500 ml-1">이름</label>
                        <input
                            type="text"
                            placeholder="홍길동"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-500 ml-1">학교</label>
                            <input
                                type="text"
                                placeholder="서울고"
                                value={school}
                                onChange={(e) => setSchool(e.target.value)}
                                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-500 ml-1">학년</label>
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setIsGradeOpen(!isGradeOpen)}
                                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 text-left focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all flex justify-between items-center"
                                >
                                    <span className={!grade ? "text-slate-400" : "text-xl"}>{grade || "학년 선택"}</span>
                                    <span className="text-xs text-slate-400">▼</span>
                                </button>

                                {isGradeOpen && (
                                    <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden animate-fade-in max-h-60 overflow-y-auto">
                                        {["고1", "고2", "고3", "N수"].map((opt) => (
                                            <div
                                                key={opt}
                                                onClick={() => {
                                                    setGrade(opt);
                                                    setIsGradeOpen(false);
                                                }}
                                                className="p-4 text-xl font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer border-b border-slate-100 last:border-0 transition-colors"
                                            >
                                                {opt}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="p-8 pt-2 space-y-3">
                    <button
                        onClick={handleGoogleLogin}
                        disabled={isLoading}
                        className="w-full p-4 bg-white border border-slate-200 rounded-xl flex items-center justify-center gap-3 hover:bg-slate-50 transition-all group shadow-sm hover:shadow-md"
                    >
                        {/* Google Icon SVG */}
                        <svg className="w-5 h-5 group-hover:scale-110 transition-transform" viewBox="0 0 24 24">
                            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                        </svg>
                        <span className="font-bold text-slate-600 group-hover:text-slate-900">Google 계정으로 시작</span>
                    </button>

                    <button
                        onClick={handleKakaoLogin}
                        className="w-full p-4 bg-[#FEE500] rounded-xl flex items-center justify-center gap-3 hover:bg-[#FDD835] transition-all shadow-sm hover:shadow-md text-[#3c1e1e] font-bold"
                    >
                        <MessageCircle size={20} className="fill-current" />
                        <span>카카오톡으로 시작</span>
                    </button>

                    <p className="text-center text-xs text-slate-400 mt-4">
                        로그인 시 <span className="underline cursor-pointer hover:text-slate-600">이용약관</span> 및 <span className="underline cursor-pointer hover:text-slate-600">개인정보처리방침</span>에 동의하게 됩니다.
                    </p>
                </div>
            </div>
        </div>
    );
};
