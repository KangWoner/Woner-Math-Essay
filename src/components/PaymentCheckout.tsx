import React from 'react';
import { loadTossPayments } from '@tosspayments/tosspayments-sdk';

// TEST Client Key (Publicly available for testing)
const clientKey = 'test_ck_D5GePWvyJnrK0W0k6q8gLzN97Eqa';

interface PaymentCheckoutProps {
    onCancel: () => void;
    onSuccess: () => void; // Added for Test Mode
    price: number;
    orderName: string;
}

export const PaymentCheckout: React.FC<PaymentCheckoutProps> = ({ onCancel, onSuccess, price, orderName }) => {
    const handlePayment = async () => {
        try {
            const tossPayments = await loadTossPayments(clientKey);

            // Request Payment
            await (tossPayments as any).requestPayment('카드', {
                amount: price,
                orderId: 'ORDER-' + Math.random().toString(36).slice(2), // Random Order ID
                orderName: orderName,
                successUrl: window.location.origin + '/payment/success',
                failUrl: window.location.origin + '/payment/fail',
            });
        } catch (error) {
            console.error("Payment failed", error);
            alert("결제 요청 중 오류가 발생했습니다.");
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl animate-fade-in-up text-center">
                <h2 className="text-2xl font-black mb-2">결제 확인</h2>
                <p className="text-slate-500 mb-8">안전한 토스 페이먼츠로 결재합니다.</p>

                <div className="bg-slate-50 p-6 rounded-2xl mb-8 border border-slate-100">
                    <div className="flex justify-between items-center mb-2">
                        <span className="text-slate-500">상품명</span>
                        <span className="font-bold text-slate-800">{orderName}</span>
                    </div>
                    <div className="flex justify-between items-center">
                        <span className="text-slate-500">결제 금액</span>
                        <span className="font-bold text-blue-600 text-xl">{price.toLocaleString()}원</span>
                    </div>
                </div>

                <div className="flex flex-col gap-3">
                    <button
                        onClick={onSuccess}
                        className="w-full py-4 rounded-xl font-bold bg-green-500 text-white hover:bg-green-600 transition-colors shadow-lg shadow-green-200 flex items-center justify-center gap-2"
                    >
                        🧪 테스트 모드: 무료로 충전하기
                    </button>
                    <div className="flex gap-3">
                        <button
                            onClick={onCancel}
                            className="flex-1 py-4 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors"
                        >
                            취소
                        </button>
                        <button
                            onClick={handlePayment}
                            className="flex-1 py-4 rounded-xl font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200"
                        >
                            실제 결제
                        </button>
                    </div>
                </div>
                <p className="mt-4 text-xs text-slate-400">
                    * 현재 '테스트 모드'입니다. 실제 돈은 결제되지 않습니다.
                </p>
            </div>
        </div>
    );
};
