/**
 * Sample Mengantar orders used when MENGANTAR_API_KEY is unset
 * or the live API rejects the request (403 / IP whitelist / network).
 *
 * Shape matches GET https://api-public.mengantar.com/api/public/{API_KEY}/order
 * (see https://api-public.mengantar.com/docs/en/get-orders.md).
 */

const MOCK_ORDERS = [
  {
    assignee: null,
    receiverScore: { delivered: 1, rts: 0, undelivered: 0, rate: 10 },
    isBreach: false,
    COD_AMOUNT: 0,
    status: 'ON DELIVERY',
    isDeleted: false,
    isArchived: false,
    isPaid: true,
    ticketStatus: 'none',
    printedDates: [],
    isDangerousGoods: false,
    _id: 'mock-jt-1911',
    destinationMark: '',
    ORDER_ID: '261113IBBQ4K',
    SHIPPER_NAME: 'Gudang Kilap',
    SHIPPER_CONTACT: 'Budi',
    SHIPPER_PHONE: '081234567890',
    RECEIVER_NAME: 'Siti Rahayu',
    RECEIVER_ADDR1: 'Jalan Melati No. 5',
    RECEIVER_ADDR2: '',
    RECEIVER_CITY: 'JAKARTA SELATAN',
    RECEIVER_REGION: 'DKI JAKARTA',
    RECEIVER_PHONE: '081298765432',
    RECEIVER_SUBDISTRICT: 'CIPETE UTARA',
    RECEIVER_DISTRICT: 'KEBAYORAN BARU',
    ORIGIN_CODE: 'BDO',
    DESTINATION_CODE: 'JKT',
    WEIGHT: 1,
    GOODS_DESC: 'Kaos polos Kilap Premium',
    GOODS_AMOUNT: 125000,
    cnote_no: 'JT6000001911',
    user_id: 'mock-user',
    batch: '26111310KDX9LE',
    price: 11000,
    estimatedPrice: 11000,
    courier: 'JT',
    SERVICE_CODE: 'REG',
    lastStatusChange: '2026-12-07T02:15:00.000Z',
    createdAt: '2026-12-06T03:47:00.448Z',
    history: [
      { date: '06-12-2026 10:48', desc: 'Pesanan dibuat di Mengantar. Menunggu pickup.', code: 'PENDING PICKUP', location: 'BANDUNG' },
      { date: '06-12-2026 14:20', desc: 'Paket dijemput kurir J&T.', code: 'PICKED UP', location: 'BANDUNG' },
      { date: '06-12-2026 19:05', desc: 'Pesanan diproses di sorting center Bandung.', code: 'ON TRANSIT', location: 'BANDUNG DC' },
      { date: '07-12-2026 05:12', desc: 'Pesanan tiba di hub Jakarta.', code: 'ON TRANSIT', location: 'JAKARTA HUB' },
      { date: '07-12-2026 09:15', desc: 'Pesanan dalam proses pengantaran.', code: 'ON DELIVERY', location: 'KEBAYORAN BARU' },
    ],
    proofHistory: [],
  },
  {
    assignee: null,
    receiverScore: { delivered: 2, rts: 0, undelivered: 0, rate: 10 },
    isBreach: false,
    COD_AMOUNT: 0,
    status: 'DELIVERED',
    isDeleted: false,
    isArchived: false,
    isPaid: true,
    ticketStatus: 'none',
    printedDates: ['2026-12-04T04:05:14.407Z'],
    isDangerousGoods: false,
    _id: 'mock-jne-0061',
    destinationMark: '',
    ORDER_ID: '261110KQ7M2D',
    SHIPPER_NAME: 'Gudang Kilap',
    SHIPPER_CONTACT: 'Budi',
    SHIPPER_PHONE: '081234567890',
    RECEIVER_NAME: 'Dewi Lestari',
    RECEIVER_ADDR1: 'Jl. Asia Afrika No. 12',
    RECEIVER_CITY: 'BANDUNG',
    RECEIVER_REGION: 'JAWA BARAT',
    RECEIVER_PHONE: '081377700011',
    RECEIVER_SUBDISTRICT: 'KEBON PISANG',
    RECEIVER_DISTRICT: 'SUMUR BANDUNG',
    ORIGIN_CODE: 'CGK10000',
    DESTINATION_CODE: 'BDO10000',
    WEIGHT: 0.5,
    GOODS_DESC: 'Serum pencerah Purfress 30ml',
    GOODS_AMOUNT: 189000,
    cnote_no: '0419332600020061',
    user_id: 'mock-user',
    batch: '2611101960C365',
    price: 20000,
    estimatedPrice: 20000,
    courier: 'JNE',
    SERVICE_CODE: 'REG',
    lastStatusChange: '2026-12-05T03:27:00.000Z',
    createdAt: '2026-12-04T03:47:00.448Z',
    history: [
      { date: '04-12-2026 10:48', desc: 'SHIPMENT RECEIVED AT [JAKARTA] [CGK, OUTBOUND]', code: 'RC1', location: 'JAKARTA' },
      { date: '04-12-2026 16:08', desc: 'PROCESSED AT SORTING CENTER [CGK HUB]', code: 'OP2', location: 'CGK HUB' },
      { date: '05-12-2026 07:21', desc: 'RECEIVED AT WAREHOUSE [BANDUNG]', code: 'IP1', location: 'BANDUNG' },
      { date: '05-12-2026 09:35', desc: 'WITH DELIVERY COURIER [SUMUR BANDUNG]', code: 'IP3', location: 'BANDUNG' },
      { date: '05-12-2026 10:27', desc: 'DELIVERED TO [DEWI LESTARI | 05-12-2026 10:27 | BANDUNG]', code: 'D01', location: 'BANDUNG', proofUrl: '' },
    ],
    proofHistory: [],
  },
  {
    assignee: null,
    receiverScore: { delivered: 3, rts: 0, undelivered: 0, rate: 10 },
    isBreach: false,
    COD_AMOUNT: 0,
    status: 'DELIVERED',
    isDeleted: false,
    isArchived: false,
    isPaid: true,
    ticketStatus: 'none',
    printedDates: ['2026-12-03T04:05:14.407Z'],
    isDangerousGoods: false,
    _id: 'mock-spx-1090',
    destinationMark: '',
    ORDER_ID: '261110HX4B6V',
    SHIPPER_NAME: 'Gudang Kilap',
    SHIPPER_CONTACT: 'Budi',
    SHIPPER_PHONE: '081234567890',
    RECEIVER_NAME: 'Andi Pratama',
    RECEIVER_ADDR1: 'Perumahan Griya Asri Blok C2',
    RECEIVER_CITY: 'BEKASI',
    RECEIVER_REGION: 'JAWA BARAT',
    RECEIVER_PHONE: '081511122233',
    RECEIVER_SUBDISTRICT: 'PEKAYON JAYA',
    RECEIVER_DISTRICT: 'BEKASI SELATAN',
    ORIGIN_CODE: 'BDO10000',
    DESTINATION_CODE: 'BKS20123',
    WEIGHT: 1.2,
    GOODS_DESC: 'Paket skincare Kilap (3 item)',
    GOODS_AMOUNT: 245000,
    cnote_no: 'SPXID06338721090A',
    user_id: 'mock-user',
    batch: '2611101960D471',
    price: 12500,
    estimatedPrice: 12500,
    courier: 'spx',
    SERVICE_CODE: 'SPX Standard',
    lastStatusChange: '2026-12-04T02:40:00.000Z',
    createdAt: '2026-12-03T03:52:00.448Z',
    history: [
      { date: '03-12-2026 10:52', desc: 'Pengirim telah mengatur pengiriman. Menunggu pesanan diserahkan ke pihak jasa kirim.', code: 'PENDING PICKUP' },
      { date: '03-12-2026 16:20', desc: 'Pesanan tiba di lokasi transit Bandung 2 First Mile Hub.', code: 'PICKED UP' },
      { date: '03-12-2026 22:34', desc: 'Pesanan diproses di lokasi sortir Bandung DC.', code: 'ON TRANSIT' },
      { date: '04-12-2026 06:39', desc: 'Pesanan dalam proses pengantaran.', code: 'ON DELIVERY' },
      { date: '04-12-2026 09:40', desc: 'Pesanan tiba di alamat tujuan, diterima oleh yang bersangkutan.', code: 'DELIVERED' },
    ],
    proofHistory: [
      { status: 'DELIVERED', date: '2026-12-04T02:40:45.566Z', photo: '' },
    ],
  },
  {
    assignee: null,
    receiverScore: { delivered: 0, rts: 0, undelivered: 0, rate: 0 },
    isBreach: false,
    COD_AMOUNT: 175000,
    status: 'PENDING PICKUP',
    isDeleted: false,
    isArchived: false,
    isPaid: true,
    ticketStatus: 'none',
    printedDates: [],
    isDangerousGoods: false,
    _id: 'mock-sicepat-pickup',
    destinationMark: 'Pagar hitam',
    ORDER_ID: '261205AB12CD',
    SHIPPER_NAME: 'Gudang Kilap',
    SHIPPER_CONTACT: 'Budi',
    SHIPPER_PHONE: '081234567890',
    RECEIVER_NAME: 'Rina Wulandari',
    RECEIVER_ADDR1: 'Jl. Diponegoro No. 88',
    RECEIVER_CITY: 'SURABAYA',
    RECEIVER_REGION: 'JAWA TIMUR',
    RECEIVER_PHONE: '081222233344',
    RECEIVER_SUBDISTRICT: 'DR. SOETOMO',
    RECEIVER_DISTRICT: 'TEGALSARI',
    ORIGIN_CODE: 'BDO',
    DESTINATION_CODE: 'SUB',
    WEIGHT: 0.8,
    GOODS_DESC: 'Body lotion Kilap 250ml (COD)',
    GOODS_AMOUNT: 175000,
    cnote_no: 'SICEPAT99001122',
    user_id: 'mock-user',
    batch: '26120510BATCH1',
    price: 18000,
    estimatedPrice: 23000,
    courier: 'SiCepat',
    SERVICE_CODE: 'REG',
    lastStatusChange: '2026-12-07T01:00:00.000Z',
    createdAt: '2026-12-07T01:00:00.000Z',
    history: [
      { date: '07-12-2026 08:00', desc: 'Pesanan COD dibuat. Menunggu kurir SiCepat menjemput paket.', code: 'PENDING PICKUP', location: 'BANDUNG' },
    ],
    proofHistory: [],
  },
  {
    assignee: null,
    receiverScore: { delivered: 1, rts: 1, undelivered: 0, rate: 5 },
    isBreach: true,
    COD_AMOUNT: 99000,
    status: 'RTS',
    isDeleted: false,
    isArchived: false,
    isPaid: true,
    ticketStatus: 'open',
    printedDates: ['2026-12-01T02:00:00.000Z'],
    isDangerousGoods: false,
    _id: 'mock-lion-rts',
    destinationMark: '',
    ORDER_ID: '261201RTS9XY',
    SHIPPER_NAME: 'Gudang Kilap',
    SHIPPER_CONTACT: 'Budi',
    SHIPPER_PHONE: '081234567890',
    RECEIVER_NAME: 'Budi Santoso',
    RECEIVER_ADDR1: 'Jl. Malioboro Gang 3',
    RECEIVER_CITY: 'YOGYAKARTA',
    RECEIVER_REGION: 'DI YOGYAKARTA',
    RECEIVER_PHONE: '081399988877',
    RECEIVER_SUBDISTRICT: 'SOSROMENDURAN',
    RECEIVER_DISTRICT: 'GEDONG TENGEN',
    ORIGIN_CODE: 'BDO',
    DESTINATION_CODE: 'JOG',
    WEIGHT: 0.4,
    GOODS_DESC: 'Sabun muka Kilap 100g (COD)',
    GOODS_AMOUNT: 99000,
    cnote_no: 'LIONPARCEL778899',
    user_id: 'mock-user',
    batch: '26120110BATCH9',
    price: 16000,
    estimatedPrice: 19000,
    courier: 'lion',
    SERVICE_CODE: 'REGPACK',
    lastStatusChange: '2026-12-06T08:00:00.000Z',
    createdAt: '2026-12-01T02:10:00.000Z',
    history: [
      { date: '01-12-2026 09:10', desc: 'Paket dijemput kurir Lion Parcel.', code: 'PICKED UP', location: 'BANDUNG' },
      { date: '02-12-2026 11:00', desc: 'Paket tiba di Yogyakarta.', code: 'ON TRANSIT', location: 'YOGYAKARTA' },
      { date: '03-12-2026 15:40', desc: 'Gagal antar: penerima tidak di tempat.', code: 'UNDELIVERED', location: 'YOGYAKARTA' },
      { date: '06-12-2026 15:00', desc: 'Paket dikembalikan ke pengirim (RTS).', code: 'RTS', location: 'BANDUNG' },
    ],
    proofHistory: [],
  },
]

function clone(order) {
  return JSON.parse(JSON.stringify(order))
}

function matchesKeyword(order, keyword) {
  if (!keyword) return true
  const q = String(keyword).trim().toLowerCase()
  if (!q) return true
  const hay = [
    order.ORDER_ID,
    order.cnote_no,
    order.RECEIVER_NAME,
    order.RECEIVER_PHONE,
    order.GOODS_DESC,
    order.batch,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return hay.includes(q)
}

/**
 * Search the mock catalog the same way Mengantar Tracking Search does:
 * tracking_id, order_id, or free-text keyword (resi / order / nama penerima).
 */
export function searchMockOrders(filters = {}) {
  const {
    tracking_id,
    order_id,
    keyword,
    courier,
    status,
    size = 50,
  } = filters

  let rows = MOCK_ORDERS.map(clone)

  if (tracking_id) {
    const id = String(tracking_id).trim().toLowerCase()
    rows = rows.filter((o) => String(o.cnote_no || '').toLowerCase() === id)
  } else if (order_id) {
    const id = String(order_id).trim().toLowerCase()
    rows = rows.filter((o) => String(o.ORDER_ID || '').toLowerCase() === id)
  } else {
    rows = rows.filter((o) => matchesKeyword(o, keyword))
    if (courier) {
      rows = rows.filter(
        (o) => String(o.courier || '').toLowerCase() === String(courier).toLowerCase(),
      )
    }
    if (status) {
      const wanted = String(status)
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
      if (wanted.length) {
        rows = rows.filter((o) => wanted.includes(String(o.status || '').toUpperCase()))
      }
    }
  }

  const limit = Math.min(100, Math.max(1, Number(size) || 50))
  return {
    success: true,
    data: rows.slice(0, limit),
    nextCursor: '',
    count: rows.length,
  }
}

export function getMockCatalog() {
  return MOCK_ORDERS.map(clone)
}
