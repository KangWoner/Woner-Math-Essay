
import React, { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebaseConfig';

declare global {
    interface Window {
        Kakao: any;
    }
}

export const KakaoCallback: React.FC = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();

    useEffect(() => {
        const code = searchParams.get('code');
        if (code) {
            handleKakaoLogin(code);
        } else {
            alert("카카오 로그인 코드가 없습니다.");
            navigate('/');
        }
    }, []);

    const handleKakaoLogin = async (code: string) => {
        try {
            // Since we don't have a backend processing the code with Client Secret,
            // we will use the REST API from the client side (Implicit-like exchange) 
            // OR simply rely on the JS SDK if we were using it to exchange.
            // But normally 'authorize' gives a code. We need to exchange it for a token.

            // NOTE: Doing this client-side exposes the Client ID (REST API Key), 
            // but for this prototype/MVP without a dedicated node backend route for this, 
            // we will fetch the token directly.

            // However, typical JS SDK flow: `Kakao.Auth.authorize` -> redirect -> code.
            // To get token, we POST to https://kauth.kakao.com/oauth/token

            const REST_API_KEY = 'YOUR_KAKAO_REST_API_KEY'; // User needs to input this
            const REDIRECT_URI = window.location.origin + '/oauth/callback/kakao';

            const payload = new URLSearchParams({
                grant_type: 'authorization_code',
                client_id: REST_API_KEY,
                redirect_uri: REDIRECT_URI,
                code: code,
            });

            const response = await fetch('https://kauth.kakao.com/oauth/token', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
                },
                body: payload,
            });

            const data = await response.json();

            if (data.access_token) {
                // Now get user info
                window.Kakao.Auth.setAccessToken(data.access_token);

                window.Kakao.API.request({
                    url: '/v2/user/me',
                    success: async function (res: any) {
                        const kakaoId = res.id.toString();
                        const nickname = res.properties?.nickname || "KakaoUser";

                        // Save to Firestore
                        await setDoc(doc(db, 'users', `kakao_${kakaoId}`), {
                            uid: `kakao_${kakaoId}`,
                            displayName: nickname,
                            provider: 'kakao',
                            lastLogin: serverTimestamp(),
                        }, { merge: true });

                        alert(`카카오 로그인 성공! 환영합니다, ${nickname}님.`);
                        navigate('/home');
                    },
                    fail: function (error: any) {
                        console.error(error);
                        alert('사용자 정보 요청 실패');
                        navigate('/');
                    },
                });
            } else {
                console.error("Token Error", data);
                alert("카카오 토큰 발급 실패. REST API Key 설정을 확인해주세요.");
                navigate('/');
            }

        } catch (error) {
            console.error("Callback Error", error);
            alert("로그인 처리 중 오류가 발생했습니다.");
            navigate('/');
        }
    };

    return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50">
            <div className="animate-spin text-4xl mb-4">⏳</div>
            <h2 className="text-2xl font-bold text-slate-700">카카오 로그인 처리 중...</h2>
            <p className="text-slate-500 mt-2">잠시만 기다려주세요.</p>
        </div>
    );
};
