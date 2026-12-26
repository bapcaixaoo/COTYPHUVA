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

export type ColorGroup = 'lime' | 'sky' | 'coral' | 'amber' | 'crimson' | 'royal';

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
  /** icon emoji (tên file trong client/public/assets/emoji) */
  icon?: string;
  taxAmount?: number;
}

export const BOARD_SIZE = 32;
export const START_INDEX = 0;
export const JAIL_INDEX = 8;
export const FESTIVAL_INDEX = 16;
export const AIRPORT_INDEX = 24;

export const GO_SALARY = 200;
export const JAIL_FINE = 100;
export const BEACH_RENT = [50, 120, 250, 500];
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
  crimson: '#E11D48',
  royal: '#7C3AED',
};

export const GROUP_NAMES: Record<ColorGroup, string> = {
  lime: 'Miền Tây',
  sky: 'Miền Trung',
  coral: 'Tây Nguyên',
  amber: 'Duyên Hải',
  crimson: 'Miền Bắc',
  royal: 'Đô Thị Lớn',
};

export const ALL_GROUPS: ColorGroup[] = ['lime', 'sky', 'coral', 'amber', 'crimson', 'royal'];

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
  icon: 'party_popper',
});

export const BOARD: Cell[] = [
  { index: 0, type: 'start', name: 'Xuất Phát', sub: 'Qua +200K · Đáp Mở Quà', icon: 'chequered_flag' },
  P(1, 'Cần Thơ', 'lime', 80, [8, 35, 90, 210, 320, 480], 50),
  { index: 2, type: 'chance', name: 'Cơ Hội', sub: 'Rút thẻ bất ngờ', icon: 'red_question_mark' },
  P(3, 'Bến Tre', 'lime', 90, [10, 40, 100, 230, 350, 520], 50),
  B(4, 'Biển Mỹ Khê'),
  P(5, 'Cà Mau', 'lime', 100, [12, 45, 115, 250, 380, 560], 50),
  P(6, 'Huế', 'sky', 130, [14, 60, 145, 310, 460, 680], 70),
  P(7, 'Hội An', 'sky', 140, [16, 65, 160, 340, 500, 720], 70),

  { index: 8, type: 'jail', name: 'Nhà Tù', sub: 'Vào khám (tối đa 3 lượt)', icon: 'police_car_light' },
  P(9, 'Quy Nhơn', 'sky', 150, [18, 70, 175, 360, 540, 760], 70),
  { index: 10, type: 'chest', name: 'Khí Vận', sub: 'Quà tặng may mắn', icon: 'wrapped_gift' },
  P(11, 'Đà Lạt', 'coral', 180, [22, 90, 220, 460, 680, 950], 100),
  B(12, 'Biển Nha Trang'),
  P(13, 'Buôn Ma Thuột', 'coral', 190, [24, 95, 235, 490, 720, 1000], 100),
  { index: 14, type: 'tax', name: 'Thuế Du Lịch', sub: 'Nộp 150K', taxAmount: 150, icon: 'money_bag' },
  P(15, 'Pleiku', 'coral', 200, [26, 105, 250, 520, 760, 1050], 100),

  { index: 16, type: 'festival', name: 'Lễ Hội', sub: 'Chọn 1 ô đất ×2 thuê', icon: 'party_popper' },
  P(17, 'Vũng Tàu', 'amber', 230, [30, 120, 290, 600, 860, 1200], 120),
  { index: 18, type: 'chance', name: 'Cơ Hội', sub: 'Rút thẻ bất ngờ', icon: 'red_question_mark' },
  P(19, 'Phan Thiết', 'amber', 240, [32, 130, 310, 630, 900, 1250], 120),
  B(20, 'Biển Mũi Né'),
  P(21, 'Ninh Thuận', 'amber', 250, [35, 140, 330, 660, 940, 1300], 120),
  P(22, 'Sa Pa', 'crimson', 290, [40, 165, 390, 760, 1080, 1480], 150),
  P(23, 'Hạ Long', 'crimson', 300, [44, 175, 410, 800, 1140, 1560], 150),

  { index: 24, type: 'airport', name: 'Sân Bay', sub: 'Bay tới ô bất kỳ', icon: 'airplane' },
  P(25, 'Hải Phòng', 'crimson', 320, [48, 190, 440, 840, 1200, 1650], 150),
  { index: 26, type: 'chest', name: 'Khí Vận', sub: 'Quà tặng may mắn', icon: 'wrapped_gift' },
  P(27, 'Đà Nẵng', 'royal', 360, [55, 220, 520, 980, 1380, 1900], 200),
  B(28, 'Đảo Phú Quốc'),
  P(29, 'Hà Nội', 'royal', 380, [60, 240, 560, 1060, 1480, 2050], 200),
  { index: 30, type: 'tax', name: 'Thuế Sang Trọng', sub: 'Nộp 200K', taxAmount: 200, icon: 'gem_stone' },
  P(31, 'TP.HCM', 'royal', 420, [70, 270, 640, 1200, 1650, 2300], 200),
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

export function buyTotalCost(cellIndex: number, level: 0 | 1 | 2 | 3): number {
  const c = BOARD[cellIndex];
  return (c.price ?? 0) + level * (c.houseCost ?? 0);
}

export const formatMoney = (n: number) =>
  (n < 0 ? '-' : '') + Math.abs(Math.round(n)).toLocaleString('vi-VN') + 'K';
