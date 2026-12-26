// Bộ thẻ Cơ Hội & Khí Vận – tiếng Việt, mỗi bộ 16 thẻ

export type CardEffect =
  | { kind: 'money'; amount: number } // + nhận / - trả ngân hàng
  | { kind: 'moveTo'; target: number } // đi tới ô (qua Bắt Đầu nhận lương)
  | { kind: 'back'; steps: number }
  | { kind: 'nearestStation' } // đi tới ga gần nhất, trả gấp đôi tiền thuê
  | { kind: 'nearestUtility' } // đi tới công ty gần nhất, trả 10 × xúc xắc
  | { kind: 'jail' }
  | { kind: 'jailFree' }
  | { kind: 'repairs'; perHouse: number; perHotel: number }
  | { kind: 'payEach'; amount: number } // trả mỗi người chơi
  | { kind: 'collectEach'; amount: number }; // nhận từ mỗi người chơi

export interface Card {
  id: string;
  text: string;
  effect: CardEffect;
}

export const CHANCE_CARDS: Card[] = [
  { id: 'c1', text: 'Tiến thẳng tới ô Bắt Đầu. Nhận 200K.', effect: { kind: 'moveTo', target: 0 } },
  { id: 'c2', text: 'Bay sang Seoul dự hội nghị. Nếu đi qua Bắt Đầu, nhận 200K.', effect: { kind: 'moveTo', target: 24 } },
  { id: 'c3', text: 'Về Huế thăm cố đô. Nếu đi qua Bắt Đầu, nhận 200K.', effect: { kind: 'moveTo', target: 11 } },
  { id: 'c4', text: 'Đi tới Công ty gần nhất. Nếu đã có chủ, tung xúc xắc và trả gấp 10 lần số điểm.', effect: { kind: 'nearestUtility' } },
  { id: 'c5', text: 'Đi tới Nhà ga / Sân bay gần nhất. Nếu đã có chủ, trả gấp đôi tiền thuê.', effect: { kind: 'nearestStation' } },
  { id: 'c6', text: 'Bắt chuyến tới Nhà ga / Sân bay gần nhất. Nếu đã có chủ, trả gấp đôi tiền thuê.', effect: { kind: 'nearestStation' } },
  { id: 'c7', text: 'Ngân hàng trả cổ tức cho bạn 50K.', effect: { kind: 'money', amount: 50 } },
  { id: 'c8', text: 'Thẻ Ra Tù Miễn Phí. Giữ lại để dùng khi cần (có thể đem giao dịch).', effect: { kind: 'jailFree' } },
  { id: 'c9', text: 'Quên ví ở quán cà phê – lùi lại 3 ô.', effect: { kind: 'back', steps: 3 } },
  { id: 'c10', text: 'Bị bắt vì vượt đèn đỏ! Vào thẳng Nhà Tù, không đi qua Bắt Đầu.', effect: { kind: 'jail' } },
  { id: 'c11', text: 'Bảo trì toàn bộ công trình: 25K mỗi nhà, 100K mỗi khách sạn.', effect: { kind: 'repairs', perHouse: 25, perHotel: 100 } },
  { id: 'c12', text: 'Phạt chạy quá tốc độ 15K.', effect: { kind: 'money', amount: -15 } },
  { id: 'c13', text: 'Lên tàu ở Ga Hà Nội. Nếu đi qua Bắt Đầu, nhận 200K.', effect: { kind: 'moveTo', target: 5 } },
  { id: 'c14', text: 'Du lịch New York! Tiến tới New York.', effect: { kind: 'moveTo', target: 39 } },
  { id: 'c15', text: 'Bạn được bầu làm Chủ tịch Hội đồng quản trị. Trả mỗi người chơi 50K.', effect: { kind: 'payEach', amount: 50 } },
  { id: 'c16', text: 'Khoản đầu tư bất động sản sinh lời. Nhận 150K.', effect: { kind: 'money', amount: 150 } },
];

export const CHEST_CARDS: Card[] = [
  { id: 'k1', text: 'Tiến thẳng tới ô Bắt Đầu. Nhận 200K.', effect: { kind: 'moveTo', target: 0 } },
  { id: 'k2', text: 'Ngân hàng tính nhầm có lợi cho bạn. Nhận 200K.', effect: { kind: 'money', amount: 200 } },
  { id: 'k3', text: 'Khám sức khoẻ định kỳ. Trả 50K.', effect: { kind: 'money', amount: -50 } },
  { id: 'k4', text: 'Bán cổ phiếu có lãi. Nhận 50K.', effect: { kind: 'money', amount: 50 } },
  { id: 'k5', text: 'Thẻ Ra Tù Miễn Phí. Giữ lại để dùng khi cần (có thể đem giao dịch).', effect: { kind: 'jailFree' } },
  { id: 'k6', text: 'Trốn thuế bị phát hiện! Vào thẳng Nhà Tù, không đi qua Bắt Đầu.', effect: { kind: 'jail' } },
  { id: 'k7', text: 'Quỹ tiết kiệm Tết đáo hạn. Nhận 100K.', effect: { kind: 'money', amount: 100 } },
  { id: 'k8', text: 'Hoàn thuế thu nhập cá nhân. Nhận 20K.', effect: { kind: 'money', amount: 20 } },
  { id: 'k9', text: 'Hôm nay là sinh nhật bạn! Nhận 10K mừng tuổi từ mỗi người chơi.', effect: { kind: 'collectEach', amount: 10 } },
  { id: 'k10', text: 'Bảo hiểm nhân thọ đáo hạn. Nhận 100K.', effect: { kind: 'money', amount: 100 } },
  { id: 'k11', text: 'Viện phí sau trận ốm. Trả 100K.', effect: { kind: 'money', amount: -100 } },
  { id: 'k12', text: 'Đóng học phí cho khoá học tiếng Anh. Trả 50K.', effect: { kind: 'money', amount: -50 } },
  { id: 'k13', text: 'Nhận phí tư vấn dự án. Nhận 25K.', effect: { kind: 'money', amount: 25 } },
  { id: 'k14', text: 'Nâng cấp đường phố: 40K mỗi nhà, 115K mỗi khách sạn.', effect: { kind: 'repairs', perHouse: 40, perHotel: 115 } },
  { id: 'k15', text: 'Đạt giải Nhì cuộc thi ảnh đẹp du lịch. Nhận 10K.', effect: { kind: 'money', amount: 10 } },
  { id: 'k16', text: 'Nhận thừa kế từ người họ hàng xa. Nhận 100K.', effect: { kind: 'money', amount: 100 } },
];
