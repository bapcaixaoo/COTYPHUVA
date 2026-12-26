// Bộ thẻ Cơ Hội & Khí Vận – tiếng Việt vui nhộn, bản đồ 32 tỉnh thành

export type CardEffect =
  | { kind: 'money'; amount: number } // + nhận / - trả ngân hàng
  | { kind: 'moveTo'; target: number } // đi tới ô (qua Bắt Đầu nhận lương)
  | { kind: 'back'; steps: number }
  | { kind: 'nearestBeach' } // tới Bãi Biển gần nhất, trả ×2 tiền thuê
  | { kind: 'jail' }
  | { kind: 'jailFree' }
  | { kind: 'rentFree' } // thẻ Miễn Tiền Thuê 1 lần
  | { kind: 'repairs'; perHouse: number; perHotel: number }
  | { kind: 'payEach'; amount: number }
  | { kind: 'collectEach'; amount: number };

export interface Card {
  id: string;
  text: string;
  effect: CardEffect;
}

export const CHANCE_CARDS: Card[] = [
  { id: 'c1', text: 'Về thẳng ô Bắt Đầu nhận lương & mở quà!', effect: { kind: 'moveTo', target: 0 } },
  { id: 'c2', text: 'Đặt vé thẳng tới Sân Bay bay du lịch miễn phí!', effect: { kind: 'moveTo', target: 24 } },
  { id: 'c3', text: 'Kéo cả nhà tới Lễ Hội mở tiệc ×2 tiền thuê!', effect: { kind: 'moveTo', target: 16 } },
  { id: 'c4', text: 'Trốn nắng ra Bãi Biển gần nhất! Nếu có chủ, trả ×2 tiền thuê.', effect: { kind: 'nearestBeach' } },
  { id: 'c5', text: 'Lướt sóng ra Đảo Phú Quốc nghỉ dưỡng! (Qua Bắt Đầu +200K)', effect: { kind: 'moveTo', target: 28 } },
  { id: 'c6', text: 'Thẻ Miễn Tiền Thuê VIP (1 lần)! Giữ để né phát đau ví.', effect: { kind: 'rentFree' } },
  { id: 'c7', text: 'Trúng mánh cà phê muối Huế! Nhận ngay 120K.', effect: { kind: 'money', amount: 120 } },
  { id: 'c8', text: 'Thẻ Ra Khám Miễn Phí! Dùng khi lỡ sa chân vào tù.', effect: { kind: 'jailFree' } },
  { id: 'c9', text: 'Quên nón bảo hiểm ở quán phở — lùi lại 2 ô.', effect: { kind: 'back', steps: 2 } },
  { id: 'c10', text: 'Đỗ xe sai chỗ! Vào thẳng Nhà Tù ngồi hóng gió.', effect: { kind: 'jail' } },
  { id: 'c11', text: 'Bảo trì nhà cửa mùa mưa bão: 25K/nhà, 80K/khách sạn.', effect: { kind: 'repairs', perHouse: 25, perHotel: 80 } },
  { id: 'c12', text: 'Quẩy phố đi bộ TP.HCM! Tiến tới TP.HCM.', effect: { kind: 'moveTo', target: 31 } },
  { id: 'c13', text: 'Hẹn bạn uống trà đá Hồ Gươm! Tiến tới Hà Nội.', effect: { kind: 'moveTo', target: 29 } },
  { id: 'c14', text: 'Bao trà sữa toàn hội bạn! Trả mỗi người 40K.', effect: { kind: 'payEach', amount: 40 } },
  { id: 'c15', text: 'Chốt đơn đất đẹp sinh lời nóng! Nhận 180K.', effect: { kind: 'money', amount: 180 } },
  { id: 'c16', text: 'Đánh rơi vé xe trên phố cổ — mất 50K.', effect: { kind: 'money', amount: -50 } },
];

export const CHEST_CARDS: Card[] = [
  { id: 'k1', text: 'Lên tàu về thẳng Bắt Đầu nhận quà lớn!', effect: { kind: 'moveTo', target: 0 } },
  { id: 'k2', text: 'Thưởng Tết bất ngờ về tài khoản! Nhận 220K.', effect: { kind: 'money', amount: 220 } },
  { id: 'k3', text: 'Đi chợ đêm Đà Lạt quá tay — trả 60K.', effect: { kind: 'money', amount: -60 } },
  { id: 'k4', text: 'Bán dừa Bến Tre đắt hàng! Nhận 100K.', effect: { kind: 'money', amount: 100 } },
  { id: 'k5', text: 'Thẻ Ra Khám Miễn Phí! Cứu cánh lúc cấp bách.', effect: { kind: 'jailFree' } },
  { id: 'k6', text: 'Thẻ Miễn Tiền Thuê VIP (1 lần)! Đi nhờ đất bạn không lo tốn tiền.', effect: { kind: 'rentFree' } },
  { id: 'k7', text: 'Trốn thuế bị tóm! Vào thẳng Nhà Tù.', effect: { kind: 'jail' } },
  { id: 'k8', text: 'Hoàn thuế du lịch cuối năm! Nhận 80K.', effect: { kind: 'money', amount: 80 } },
  { id: 'k9', text: 'Sinh nhật rình rang! Nhận 50K lì xì từ mỗi người chơi.', effect: { kind: 'collectEach', amount: 50 } },
  { id: 'k10', text: 'Tiền lãi gửi tiết kiệm đáo hạn! Nhận 150K.', effect: { kind: 'money', amount: 150 } },
  { id: 'k11', text: 'Nâng cấp xe máy xuyên Việt — trả 90K.', effect: { kind: 'money', amount: -90 } },
  { id: 'k12', text: 'Check-in Biển Mỹ Khê trúng giải ảnh đẹp! Nhận 110K.', effect: { kind: 'money', amount: 110 } },
  { id: 'k13', text: 'Sơn sửa mặt tiền đón khách du lịch: 30K/nhà, 95K/khách sạn.', effect: { kind: 'repairs', perHouse: 30, perHotel: 95 } },
  { id: 'k14', text: 'Trúng số kiến thiết giải nhỏ! Nhận 130K.', effect: { kind: 'money', amount: 130 } },
  { id: 'k15', text: 'Thưởng dự án du lịch Hạ Long! Nhận 160K.', effect: { kind: 'money', amount: 160 } },
  { id: 'k16', text: 'Đổi vé máy bay phút chót — trả 70K.', effect: { kind: 'money', amount: -70 } },
];
