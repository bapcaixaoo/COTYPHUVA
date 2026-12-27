// Dữ liệu bàn cờ 32 ô đối xứng – Chủ đề Tỉnh Thành Việt Nam & 4 Bãi Biển nổi tiếng

export type CellType =
  | 'start'
  | 'property'
  | 'beach'
  | 'chance'
  | 'chest'
  | 'tax'
  | 'jail'
  | 'festival'
  | 'airport';

export type ColorGroup = 'lime' | 'sky' | 'coral' | 'amber' | 'teal' | 'bronze' | 'crimson' | 'royal';

export interface Cell {
  index: number;
  type: CellType;
  name: string;
  /** dòng phụ hiển thị */
  sub?: string;
  group?: ColorGroup;
  price?: number;
  /** tiền thuê: [đất trống, 1 nhà, 2 nhà, 3 nhà, 4 nhà, khách sạn] */
  rent?: number[];
  houseCost?: number;
  taxAmount?: number;
}

export const BOARD_SIZE = 32;
export const START_INDEX = 0;
export const JAIL_INDEX = 8;
export const FESTIVAL_INDEX = 16;
export const AIRPORT_INDEX = 24;
export const VIP_TAX_INDEX = 30;

export const GO_SALARY = 200;
export const JAIL_FINE = 100;
export const BEACH_RENT = [50, 120, 250, 500];
export const SELL_VALUE_RATE = 0.95;
export const VIP_TAX_RATE = 0.1;
export const MAX_HOUSES = 48;
export const MAX_HOTELS = 18;

export const WIN_MONOPOLIES = 3;
export const WIN_HOTELS = 6;
export const WIN_BEACHES = 4;

export const GROUP_COLORS: Record<ColorGroup, string> = {
  lime: '#65A30D',
  sky: '#0284C7',
  coral: '#EC4899',
  amber: '#F59E0B',
  teal: '#0D9488',
  bronze: '#9A3412',
  crimson: '#E11D48',
  royal: '#7C3AED',
};

export const GROUP_NAMES: Record<ColorGroup, string> = {
  lime: 'Miền Tây',
  sky: 'Miền Trung',
  coral: 'Tây Nguyên',
  amber: 'Duyên Hải',
  teal: 'Tây Bắc',
  bronze: 'Miền Bắc',
  crimson: 'Đô Thị',
  royal: 'Siêu Đô Thị',
};

export const ALL_GROUPS: ColorGroup[] = ['lime', 'sky', 'coral', 'amber', 'teal', 'bronze', 'crimson', 'royal'];

const P = (
  index: number,
  name: string,
  group: ColorGroup,
  price: number,
  rent: number[],
  houseCost: number,
): Cell => ({
  index,
  type: 'property',
  name,
  sub: GROUP_NAMES[group],
  group,
  price,
  rent,
  houseCost,
});

const B = (index: number, name: string): Cell => ({
  index,
  type: 'beach',
  name,
  sub: 'Bãi Biển',
  price: 200,
});

export const BOARD: Cell[] = [
  { index: 0, type: 'start', name: 'Xuất Phát', sub: 'Qua +200K · Đáp Mở Quà' },
  P(1, 'Cần Thơ', 'lime', 70, [8, 30, 75, 160, 250, 360], 40),
  { index: 2, type: 'chance', name: 'Cơ Hội', sub: 'Rút thẻ bất ngờ' },
  P(3, 'Bến Tre', 'lime', 80, [10, 35, 85, 180, 280, 400], 40),
  B(4, 'Mỹ Khê'),
  P(5, 'Huế', 'sky', 100, [12, 45, 105, 220, 330, 460], 50),
  P(6, 'Hội An', 'sky', 110, [14, 50, 115, 240, 360, 500], 50),
  P(7, 'Quy Nhơn', 'sky', 120, [16, 55, 125, 260, 390, 540], 50),

  { index: 8, type: 'jail', name: 'Nhà Tù', sub: 'Vào khám (tối đa 3 lượt)' },
  P(9, 'Đà Lạt', 'coral', 135, [18, 65, 145, 295, 430, 600], 65),
  { index: 10, type: 'chest', name: 'Khí Vận', sub: 'Quà tặng may mắn' },
  P(11, 'Đắk Lắk', 'coral', 145, [20, 70, 155, 315, 460, 640], 65),
  B(12, 'Nha Trang'),
  P(13, 'Phan Thiết', 'amber', 160, [22, 80, 175, 350, 505, 700], 75),
  P(14, 'Ninh Thuận', 'amber', 170, [24, 85, 185, 370, 535, 740], 75),
  P(15, 'Vũng Tàu', 'amber', 180, [26, 90, 195, 390, 565, 780], 75),

  { index: 16, type: 'festival', name: 'Lễ Hội', sub: 'Chọn 1 ô đất ×2 thuê' },
  P(17, 'Sa Pa', 'teal', 195, [28, 100, 215, 425, 610, 830], 90),
  { index: 18, type: 'chance', name: 'Cơ Hội', sub: 'Rút thẻ bất ngờ' },
  P(19, 'Hà Giang', 'teal', 205, [30, 105, 225, 445, 640, 870], 90),
  B(20, 'Mũi Né'),
  P(21, 'Ninh Bình', 'bronze', 220, [32, 115, 245, 475, 680, 920], 100),
  P(22, 'Hạ Long', 'bronze', 230, [34, 120, 260, 500, 715, 960], 100),
  P(23, 'Hải Phòng', 'bronze', 240, [36, 125, 275, 525, 750, 1000], 100),

  { index: 24, type: 'airport', name: 'Sân Bay', sub: 'Bay tới ô bất kỳ' },
  P(25, 'Bắc Ninh', 'crimson', 255, [40, 135, 295, 555, 790, 1050], 115),
  P(26, 'Bình Dương', 'crimson', 265, [42, 145, 310, 580, 825, 1100], 115),
  P(27, 'Đà Nẵng', 'crimson', 275, [44, 155, 325, 605, 860, 1150], 115),
  B(28, 'Phú Quốc'),
  P(29, 'Hà Nội', 'royal', 295, [48, 170, 355, 650, 920, 1220], 130),
  { index: 30, type: 'tax', name: 'Thuế VIP', sub: '10% giá trị nhà (không tính bãi biển)' },
  P(31, 'TP.HCM', 'royal', 310, [52, 180, 380, 690, 975, 1300], 130),
];

export const OWNABLE_TYPES: CellType[] = ['property', 'beach'];
export const isOwnable = (i: number) => OWNABLE_TYPES.includes(BOARD[i]?.type);

export const GROUP_MEMBERS: Record<ColorGroup, number[]> = BOARD.reduce(
  (acc, c) => {
    if (c.group) (acc[c.group] ||= []).push(c.index);
    return acc;
  },
  {} as Record<ColorGroup, number[]>,
);

export const BEACHES = BOARD.filter((c) => c.type === 'beach').map((c) => c.index);

export const mortgageValue = (i: number) => Math.floor((BOARD[i].price ?? 0) / 2);
export const unmortgageCost = (i: number) => Math.ceil(mortgageValue(i) * 1.1);

export function buyTotalCost(cellIndex: number, level: 0 | 1): number {
  const c = BOARD[cellIndex];
  return (c.price ?? 0) + level * (c.houseCost ?? 0);
}

export const formatMoney = (n: number) =>
  (n < 0 ? '-' : '') + Math.abs(Math.round(n)).toLocaleString('vi-VN') + 'K';
