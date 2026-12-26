// Dữ liệu bàn cờ 40 ô – chủ đề Việt Nam (nhóm rẻ) → Thế giới (nhóm đắt)

export type CellType =
  | 'go'
  | 'property'
  | 'station'
  | 'utility'
  | 'chance'
  | 'chest'
  | 'tax'
  | 'jail'
  | 'parking'
  | 'gotojail';

export type ColorGroup =
  | 'brown'
  | 'lightblue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'blue';

export interface Cell {
  index: number;
  type: CellType;
  name: string;
  /** dòng phụ hiển thị (quốc gia / mô tả ngắn) */
  sub?: string;
  group?: ColorGroup;
  price?: number;
  /** tiền thuê: [đất trống, 1 nhà, 2 nhà, 3 nhà, 4 nhà, khách sạn] */
  rent?: number[];
  houseCost?: number;
  /** mã cờ quốc gia (flag-icons) */
  flag?: string;
  /** icon emoji (tên file trong assets/emoji) */
  icon?: string;
  taxAmount?: number;
}

export const GROUP_COLORS: Record<ColorGroup, string> = {
  brown: '#8B5A2B',
  lightblue: '#7FD3F7',
  pink: '#E0559B',
  orange: '#F7941D',
  red: '#E53935',
  yellow: '#FDD835',
  green: '#2E9E4F',
  blue: '#1E5BC6',
};

export const GROUP_NAMES: Record<ColorGroup, string> = {
  brown: 'Nâu',
  lightblue: 'Xanh nhạt',
  pink: 'Hồng',
  orange: 'Cam',
  red: 'Đỏ',
  yellow: 'Vàng',
  green: 'Xanh lá',
  blue: 'Xanh dương',
};

const P = (
  index: number,
  name: string,
  sub: string,
  group: ColorGroup,
  price: number,
  rent: number[],
  houseCost: number,
  flag: string,
): Cell => ({ index, type: 'property', name, sub, group, price, rent, houseCost, flag });

export const BOARD: Cell[] = [
  { index: 0, type: 'go', name: 'Bắt Đầu', sub: 'Nhận 200K khi đi qua', icon: 'chequered_flag' },
  P(1, 'Hà Giang', 'Việt Nam', 'brown', 60, [2, 10, 30, 90, 160, 250], 50, 'vn'),
  { index: 2, type: 'chest', name: 'Khí Vận', icon: 'wrapped_gift' },
  P(3, 'Cao Bằng', 'Việt Nam', 'brown', 60, [4, 20, 60, 180, 320, 450], 50, 'vn'),
  { index: 4, type: 'tax', name: 'Thuế Thu Nhập', sub: 'Nộp 200K', taxAmount: 200, icon: 'money_bag' },
  { index: 5, type: 'station', name: 'Ga Hà Nội', sub: 'Nhà ga', price: 200, icon: 'station' },
  P(6, 'Sa Pa', 'Việt Nam', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 50, 'vn'),
  { index: 7, type: 'chance', name: 'Cơ Hội', icon: 'red_question_mark' },
  P(8, 'Hạ Long', 'Việt Nam', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 50, 'vn'),
  P(9, 'Ninh Bình', 'Việt Nam', 'lightblue', 120, [8, 40, 100, 300, 450, 600], 50, 'vn'),
  { index: 10, type: 'jail', name: 'Nhà Tù', sub: 'Thăm tù', icon: 'police_car_light' },
  P(11, 'Huế', 'Việt Nam', 'pink', 140, [10, 50, 150, 450, 625, 750], 100, 'vn'),
  { index: 12, type: 'utility', name: 'Điện Lực', sub: 'Công ty', price: 150, icon: 'high_voltage' },
  P(13, 'Hội An', 'Việt Nam', 'pink', 140, [10, 50, 150, 450, 625, 750], 100, 'vn'),
  P(14, 'Đà Nẵng', 'Việt Nam', 'pink', 160, [12, 60, 180, 500, 700, 900], 100, 'vn'),
  { index: 15, type: 'station', name: 'Ga Sài Gòn', sub: 'Nhà ga', price: 200, icon: 'station' },
  P(16, 'Đà Lạt', 'Việt Nam', 'orange', 180, [14, 70, 200, 550, 750, 950], 100, 'vn'),
  { index: 17, type: 'chest', name: 'Khí Vận', icon: 'wrapped_gift' },
  P(18, 'Nha Trang', 'Việt Nam', 'orange', 180, [14, 70, 200, 550, 750, 950], 100, 'vn'),
  P(19, 'Phú Quốc', 'Việt Nam', 'orange', 200, [16, 80, 220, 600, 800, 1000], 100, 'vn'),
  { index: 20, type: 'parking', name: 'Công Viên', sub: 'Nghỉ miễn phí', icon: 'party_popper' },
  P(21, 'Bangkok', 'Thái Lan', 'red', 220, [18, 90, 250, 700, 875, 1050], 150, 'th'),
  { index: 22, type: 'chance', name: 'Cơ Hội', icon: 'red_question_mark' },
  P(23, 'Singapore', 'Singapore', 'red', 220, [18, 90, 250, 700, 875, 1050], 150, 'sg'),
  P(24, 'Seoul', 'Hàn Quốc', 'red', 240, [20, 100, 300, 750, 925, 1100], 150, 'kr'),
  { index: 25, type: 'station', name: 'Sân Bay Nội Bài', sub: 'Sân bay', price: 200, icon: 'airplane' },
  P(26, 'Sydney', 'Úc', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 150, 'au'),
  P(27, 'Dubai', 'UAE', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 150, 'ae'),
  { index: 28, type: 'utility', name: 'Cấp Nước', sub: 'Công ty', price: 150, icon: 'droplet' },
  P(29, 'Rome', 'Ý', 'yellow', 280, [24, 120, 360, 850, 1025, 1200], 150, 'it'),
  { index: 30, type: 'gotojail', name: 'Vào Tù', sub: 'Đi thẳng vào tù', icon: 'police_car_light' },
  P(31, 'Berlin', 'Đức', 'green', 300, [26, 130, 390, 900, 1100, 1275], 200, 'de'),
  P(32, 'Paris', 'Pháp', 'green', 300, [26, 130, 390, 900, 1100, 1275], 200, 'fr'),
  { index: 33, type: 'chest', name: 'Khí Vận', icon: 'wrapped_gift' },
  P(34, 'London', 'Anh', 'green', 320, [28, 150, 450, 1000, 1200, 1400], 200, 'gb'),
  { index: 35, type: 'station', name: 'Sân Bay Tân Sơn Nhất', sub: 'Sân bay', price: 200, icon: 'airplane' },
  { index: 36, type: 'chance', name: 'Cơ Hội', icon: 'red_question_mark' },
  P(37, 'Tokyo', 'Nhật Bản', 'blue', 350, [35, 175, 500, 1100, 1300, 1500], 200, 'jp'),
  { index: 38, type: 'tax', name: 'Thuế Xa Xỉ', sub: 'Nộp 100K', taxAmount: 100, icon: 'gem_stone' },
  P(39, 'New York', 'Hoa Kỳ', 'blue', 400, [50, 200, 600, 1400, 1700, 2000], 200, 'us'),
];

export const JAIL_INDEX = 10;
export const GO_SALARY = 200;
export const JAIL_FINE = 50;
export const STATION_RENT = [25, 50, 100, 200];
export const MAX_HOUSES = 32;
export const MAX_HOTELS = 12;

export const OWNABLE_TYPES: CellType[] = ['property', 'station', 'utility'];
export const isOwnable = (i: number) => OWNABLE_TYPES.includes(BOARD[i].type);

export const GROUP_MEMBERS: Record<ColorGroup, number[]> = BOARD.reduce(
  (acc, c) => {
    if (c.group) (acc[c.group] ||= []).push(c.index);
    return acc;
  },
  {} as Record<ColorGroup, number[]>,
);

export const STATIONS = BOARD.filter((c) => c.type === 'station').map((c) => c.index);
export const UTILITIES = BOARD.filter((c) => c.type === 'utility').map((c) => c.index);

export const mortgageValue = (i: number) => Math.floor((BOARD[i].price ?? 0) / 2);
export const unmortgageCost = (i: number) => Math.ceil(mortgageValue(i) * 1.1);

export const formatMoney = (n: number) =>
  (n < 0 ? '-' : '') + Math.abs(Math.round(n)).toLocaleString('vi-VN') + 'K';
