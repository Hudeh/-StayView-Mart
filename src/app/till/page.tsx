"use client";

import { gql, useLazyQuery, useMutation, useQuery } from "@apollo/client";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { NightToggle } from "@/components/NightToggle";
import { PinDigits } from "@/components/PinDigits";
import { propertyPath, getPropertyCode } from "@/lib/property";
import { buildMartReceipt, printMartReceipt, receiptBranch, receiptSettings } from "@/lib/receipt";
import { cashierName, clearSession, getToken } from "@/lib/session";
import { openCustomerDisplay, publishCustomerCart } from "@/lib/customerDisplay";
import { loadTillIdentity, saveTillIdentity, tillLabel } from "@/lib/till";

const LOCK_KEY = "mart-screen-locked";

const DRAWER = gql`
  query currentMartDrawer {
    currentMartDrawer { id status tillNumber tillName openingFloat }
  }
`;

const LOOKUP = gql`
  query lookupMartBarcode($code: String!) {
    lookupMartBarcode(code: $code) {
      productId variantId name barcode sku unitPrice unitOfMeasure quantityOnHand trackInventory
    }
  }
`;

const SEARCH = gql`
  query searchMartCatalog($term: String!) {
    searchMartCatalog(term: $term) {
      productId variantId name barcode sku unitPrice unitOfMeasure quantityOnHand trackInventory
    }
  }
`;

const CATEGORIES = gql`
  query martCategories {
    martCategories { id name }
  }
`;

const CATEGORY_PRODUCTS = gql`
  query martCategoryProducts($categoryId: ID!) {
    martCategoryProducts(categoryId: $categoryId) {
      productId variantId name barcode sku unitPrice unitOfMeasure quantityOnHand trackInventory
    }
  }
`;

const SMART_LOOKUP = gql`
  query martSmartBarcodeLookup($code: String!) {
    martSmartBarcodeLookup(code: $code) {
      barcode name imageUrl brand found source
    }
  }
`;

const CREATE_SMART = gql`
  mutation createMartSmartProduct(
    $barcode: String!
    $name: String!
    $sellingPrice: String!
    $categoryId: ID!
    $imageUrl: String
    $stockQuantity: String
  ) {
    createMartSmartProduct(
      barcode: $barcode
      name: $name
      sellingPrice: $sellingPrice
      categoryId: $categoryId
      imageUrl: $imageUrl
      stockQuantity: $stockQuantity
    ) {
      item {
        productId variantId name barcode sku unitPrice unitOfMeasure quantityOnHand trackInventory
      }
    }
  }
`;

const HEADER = gql`
  query martReceiptHeader($branchAlias: String!) {
    branchAddresses(branchAlias: $branchAlias) {
      branchEmail branchPhone branchPhoneMobile branchCity branchState branchCountry branchAddress branchWebsiteUrl isPrimary
    }
    getBusinessBranch(branchAlias: $branchAlias) {
      status
      data {
        branchAlias
        business {
          businessName
          city
          country
          businessAddress
          businessPhone
          businessPhoneMobile
          businessEmail
          businessWebsiteUrl
          businessCity
          businessState
          businessCountry
        }
      }
    }
    martReceiptSettings { footer maxPrints }
  }
`;

const LOYALTY = gql`
  query martLoyaltyCard($phone: String) {
    martLoyaltyCard(phone: $phone) {
      phone name points value nairaPerPoint pointsPer100 active found
    }
  }
`;

const HELD = gql`
  query listHeldMartTickets {
    listHeldMartTickets {
      id receiptNumber total createdAt
      lines { productId variantId name barcode quantity unitPrice }
    }
  }
`;

const OPEN_DRAWER = gql`
  mutation openMartDrawer($openingFloat: String, $tillName: String, $tillNumber: String) {
    openMartDrawer(openingFloat: $openingFloat, tillName: $tillName, tillNumber: $tillNumber) {
      drawer { id status tillNumber tillName openingFloat }
    }
  }
`;

const CLOSE_DRAWER = gql`
  mutation closeMartDrawer($closingCash: String!, $note: String) {
    closeMartDrawer(closingCash: $closingCash, note: $note) { drawer { id status } }
  }
`;

const COMPLETE = gql`
  mutation completeMartSale(
    $lines: [MartLineInput]!
    $payments: [MartTenderInput]!
    $discount: String
    $taxRate: String
    $notes: String
    $heldSaleId: ID
    $loyaltyPhone: String
    $redeemPoints: String
  ) {
    completeMartSale(
      lines: $lines
      payments: $payments
      discount: $discount
      taxRate: $taxRate
      notes: $notes
      heldSaleId: $heldSaleId
      loyaltyPhone: $loyaltyPhone
      redeemPoints: $redeemPoints
    ) {
      sale {
        id receiptNumber subtotal discountAmount taxAmount total changeAmount
        lines { name quantity unitPrice lineTotal }
        payments { method amount bankName }
      }
    }
  }
`;

const HOLD = gql`
  mutation holdMartTicket($lines: [MartLineInput]!, $discount: String, $notes: String, $heldSaleId: ID) {
    holdMartTicket(lines: $lines, discount: $discount, notes: $notes, heldSaleId: $heldSaleId) {
      sale { id receiptNumber total }
    }
  }
`;

const CASHIER = gql`
  query currentMartCashier {
    currentMartCashier { fullName photoUrl }
  }
`;

const TILL_TAX = gql`
  query martTillTax {
    martTillTax { ratePercent flatAmount label }
  }
`;

const BANKS = gql`
  query martBanks($activeOnly: Boolean) {
    martBanks(activeOnly: $activeOnly) { id name accountNumber }
  }
`;

const SHIFT_SALES = gql`
  query martDrawerSales {
    martDrawerSales {
      id receiptNumber total status createdAt
    }
  }
`;

const RECALL = gql`
  query recallMartSale($saleId: ID!) {
    recallMartSale(saleId: $saleId) {
      id receiptNumber status subtotal discountAmount taxAmount total changeAmount
      lines { productId variantId name barcode quantity unitPrice lineTotal }
      payments { method amount bankName }
    }
  }
`;

const UNLOCK = gql`
  mutation unlockMartTill($userPin: String!) {
    unlockMartTill(userPin: $userPin) { success message }
  }
`;

const VOID = gql`
  mutation voidMartTicket($saleId: ID!, $managerPin: String!, $reason: String) {
    voidMartTicket(saleId: $saleId, managerPin: $managerPin, reason: $reason) {
      sale { id receiptNumber status }
    }
  }
`;

const AUTHORIZE_PIN = gql`
  mutation authorizeMartManagerPin($managerPin: String!) {
    authorizeMartManagerPin(managerPin: $managerPin) { success message }
  }
`;

type Item = {
  productId: string;
  variantId?: string | null;
  name: string;
  barcode?: string | null;
  unitPrice: string;
  unitOfMeasure?: string | null;
  quantityOnHand?: string | null;
  trackInventory?: boolean | null;
};

type CartLine = Item & { quantity: number };

type Sale = {
  id: string;
  receiptNumber: string;
  subtotal?: string;
  discountAmount?: string;
  taxAmount?: string;
  total: string;
  changeAmount?: string;
  status?: string;
  createdAt?: string | null;
  lines?: {
    productId: string;
    variantId?: string | null;
    name: string;
    barcode?: string | null;
    quantity: string;
    unitPrice: string;
    lineTotal?: string;
  }[];
  payments?: { method: string; amount: string; bankName?: string | null }[];
};

function pointText(value?: string | null) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "0";
  return Number.isInteger(amount) ? String(amount) : String(amount);
}

function money(value: number) {
  return value.toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function ticketWhen(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function stockAmount(value?: string | null) {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function outOfStock(item: { quantityOnHand?: string | null; trackInventory?: boolean | null }) {
  if (item.trackInventory === false) return false;
  const amount = stockAmount(item.quantityOnHand);
  return amount != null && amount <= 0;
}

function looksLikeBarcode(code: string) {
  const clean = code.trim();
  if (!clean || /\s/.test(clean)) return false;
  return /^[0-9A-Za-z-]{6,32}$/.test(clean);
}

function stockText(value?: string | null) {
  const amount = stockAmount(value);
  if (amount == null) return "";
  const text = Number.isInteger(amount) ? String(amount) : String(Math.round(amount * 1000) / 1000);
  return `stock ${text}`;
}

function smartSourceLabel(source?: string | null) {
  switch ((source || "").trim().toLowerCase()) {
    case "openfoodfacts":
      return "Open Food Facts";
    case "openbeautyfacts":
      return "Open Beauty Facts";
    case "openproductsfacts":
      return "Open Products Facts";
    case "upcitemdb":
      return "UPCitemdb";
    case "go-upc":
      return "Go-UPC";
    default:
      return source || "internet lookup";
  }
}

function errorText(error: unknown) {
  const graph = (error as { graphQLErrors?: { message?: string }[] })?.graphQLErrors?.[0]?.message;
  if (graph) return graph;
  const payload = (error as { errors?: { message?: string }[] })?.errors?.[0]?.message;
  if (payload) return payload;
  return error instanceof Error ? error.message : "Request failed";
}

function resultError(result: { errors?: readonly { message?: string }[] | null }) {
  return result.errors?.find((error) => error?.message)?.message || "";
}

function HeaderIcon({ name }: { name: "drawer" | "end" | "lock" | "out" }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    "aria-hidden": true,
  } as const;
  if (name === "drawer") {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="14" rx="2" />
        <path d="M3 10h18M9 14h6" />
      </svg>
    );
  }
  if (name === "end") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v5l3 2" />
      </svg>
    );
  }
  if (name === "lock") {
    return (
      <svg {...common}>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M10 7V5a2 2 0 0 1 2-2h7v18h-7a2 2 0 0 1-2-2v-2" />
      <path d="M15 12H3m0 0 3-3m-3 3 3 3" />
    </svg>
  );
}

export default function TillPage() {
  const router = useRouter();
  const scanRef = useRef<HTMLInputElement>(null);
  const [scan, setScan] = useState("");
  const [hits, setHits] = useState<Item[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState("0");
  const [locked, setLocked] = useState(false);
  const [pinError, setPinError] = useState("");
  const [pinReset, setPinReset] = useState(0);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [countedCash, setCountedCash] = useState("0");
  const [shiftError, setShiftError] = useState("");
  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const [transfer, setTransfer] = useState("");
  const [transferBank, setTransferBank] = useState("");
  const [bankOpen, setBankOpen] = useState(false);
  const [bankPick, setBankPick] = useState("");
  const [bankAmount, setBankAmount] = useState("");
  const [loyaltyPhone, setLoyaltyPhone] = useState("");
  const [redeemPoints, setRedeemPoints] = useState("");
  const [floatAmount, setFloatAmount] = useState("0");
  const [tillNumber, setTillNumber] = useState("");
  const [tillName, setTillName] = useState("");
  const [heldId, setHeldId] = useState<string | null>(null);
  const [heldModal, setHeldModal] = useState(false);
  const [shiftSalesModal, setShiftSalesModal] = useState(false);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [receiptRecalled, setReceiptRecalled] = useState(false);
  const [printsUsed, setPrintsUsed] = useState(0);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidError, setVoidError] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [voidPin, setVoidPin] = useState("");
  const [voidPinReset, setVoidPinReset] = useState(0);
  const [reprintOpen, setReprintOpen] = useState(false);
  const [reprintError, setReprintError] = useState("");
  const [reprintPinReset, setReprintPinReset] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState<"pay" | "hold" | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [unknownBarcode, setUnknownBarcode] = useState("");
  const [smartOpen, setSmartOpen] = useState(false);
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartSaving, setSmartSaving] = useState(false);
  const [smartError, setSmartError] = useState("");
  const [smartName, setSmartName] = useState("");
  const [smartPrice, setSmartPrice] = useState("");
  const [smartStock, setSmartStock] = useState("");
  const [smartImageUrl, setSmartImageUrl] = useState("");
  const [smartFound, setSmartFound] = useState(false);
  const [smartSource, setSmartSource] = useState("");
  const [smartCategoryId, setSmartCategoryId] = useState("");
  const [smartCategoryQuery, setSmartCategoryQuery] = useState("");

  const drawerQuery = useQuery(DRAWER, { skip: !getToken() });
  const cashierQuery = useQuery(CASHIER, { skip: !getToken() });
  const taxQuery = useQuery(TILL_TAX, { skip: !getToken() });
  const headerQuery = useQuery(HEADER, {
    variables: { branchAlias: getPropertyCode() },
    skip: !getToken() || !getPropertyCode(),
  });
  const heldQuery = useQuery(HELD, { skip: !getToken(), pollInterval: 60000 });
  const banksQuery = useQuery(BANKS, { variables: { activeOnly: true }, skip: !getToken() });
  const shiftSalesQuery = useQuery(SHIFT_SALES, { skip: !getToken() });
  const [recallSale] = useLazyQuery(RECALL);
  const [lookup] = useLazyQuery(LOOKUP);
  const [lookupLoyalty, { data: loyaltyData }] = useLazyQuery(LOYALTY);
  const [search] = useLazyQuery(SEARCH);
  const [smartLookup] = useLazyQuery(SMART_LOOKUP);
  const categoriesQuery = useQuery(CATEGORIES, { skip: !getToken() });
  const [loadCategoryProducts, categoryProductsQuery] = useLazyQuery(CATEGORY_PRODUCTS);
  const [openDrawer, { loading: opening }] = useMutation(OPEN_DRAWER);
  const [closeDrawer, { loading: closing }] = useMutation(CLOSE_DRAWER);
  const [completeSale] = useMutation(COMPLETE);
  const [holdTicket] = useMutation(HOLD);
  const [voidTicket, { loading: voiding }] = useMutation(VOID);
  const [authorizePin, { loading: authorizingReprint }] = useMutation(AUTHORIZE_PIN);
  const [unlockTill, { loading: unlocking }] = useMutation(UNLOCK);
  const [createSmartProduct] = useMutation(CREATE_SMART);

  useEffect(() => {
    if (!getToken()) router.replace(propertyPath("/login"));
    else setLocked(sessionStorage.getItem(LOCK_KEY) === "1");
  }, [router]);

  useEffect(() => {
    const saved = loadTillIdentity();
    if (saved.tillNumber) setTillNumber(saved.tillNumber);
    if (saved.tillName) setTillName(saved.tillName);
  }, []);

  const drawer = drawerQuery.data?.currentMartDrawer;
  const cashier = cashierQuery.data?.currentMartCashier;
  const displayName = cashier?.fullName || cashierName();
  const slipSettings = receiptSettings(headerQuery.data);
  const printLimitReached = printsUsed >= slipSettings.maxPrints;
  const activeTill = {
    tillNumber: (drawer?.tillNumber || tillNumber || "").trim(),
    tillName: (drawer?.tillName || tillName || "").trim(),
  };
  const activeTillLabel = tillLabel(activeTill);
  const heldTickets = (heldQuery.data?.listHeldMartTickets || []) as Sale[];
  const shiftSales = (shiftSalesQuery.data?.martDrawerSales ||
    shiftSalesQuery.data?.data?.martDrawerSales ||
    []) as Sale[];
  const banks = (banksQuery.data?.martBanks || banksQuery.data?.data?.martBanks || []) as {
    id: string;
    name: string;
    accountNumber?: string | null;
  }[];
  const hasBanks = banks.length > 0;

  useEffect(() => {
    if (!drawer) return;
    const next = {
      tillNumber: (drawer.tillNumber || "").trim(),
      tillName: (drawer.tillName || "").trim(),
    };
    if (next.tillNumber || next.tillName) {
      saveTillIdentity(next);
      if (next.tillNumber) setTillNumber(next.tillNumber);
      if (next.tillName) setTillName(next.tillName);
    }
  }, [drawer?.id, drawer?.tillNumber, drawer?.tillName]);

  function slipFor(sale: Sale, footer = slipSettings.footer, source: unknown = headerQuery.data) {
    return buildMartReceipt(
      sale,
      displayName,
      receiptBranch(source) || { branchAlias: getPropertyCode() },
      footer,
      activeTill,
    );
  }

  function drawerVars() {
    const identity = {
      tillNumber: tillNumber.trim(),
      tillName: tillName.trim(),
    };
    saveTillIdentity(identity);
    return {
      openingFloat: floatAmount || "0",
      tillNumber: identity.tillNumber || null,
      tillName: identity.tillName || null,
    };
  }

  function closeReceipt() {
    setReceipt(null);
    setReceiptRecalled(false);
    setPrintsUsed(0);
    setVoidOpen(false);
    setReprintOpen(false);
  }
  const photoUrl = cashier?.photoUrl || "";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0]?.toUpperCase() || "")
    .join("");
  const taxInfo = taxQuery.data?.martTillTax;
  const taxRate = Number(taxInfo?.ratePercent) || 0;
  const taxFlat = Number(taxInfo?.flatAmount) || 0;
  const subtotal = cart.reduce((sum, line) => sum + Number(line.unitPrice) * line.quantity, 0);
  const discountValue = Math.min(subtotal, Math.max(0, Number(discount) || 0));
  const loyalty = loyaltyData?.martLoyaltyCard ?? loyaltyData?.data?.martLoyaltyCard;
  const redeemMoney = Math.min(
    Math.max(0, subtotal - discountValue),
    Math.max(0, Number(redeemPoints) || 0) * (Number(loyalty?.nairaPerPoint) || 0),
  );
  const taxable = Math.max(0, subtotal - discountValue - redeemMoney);
  const salePoints =
    loyalty?.active === false
      ? 0
      : (Math.max(0, subtotal - discountValue) / 100) * (Number(loyalty?.pointsPer100) || 0);
  const tax = (taxable * taxRate) / 100 + taxFlat;
  const due = taxable + tax;
  const tendered = (Number(cash) || 0) + (Number(card) || 0) + (Number(transfer) || 0);
  const change = Math.max(0, tendered - due);
  const itemCount = cart.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  const itemCountLabel = Number.isInteger(itemCount) ? String(itemCount) : String(Math.round(itemCount * 1000) / 1000);

  useEffect(() => {
    const methods = [
      Number(cash) > 0 ? "Cash" : "",
      Number(card) > 0 ? "Card" : "",
      Number(transfer) > 0 ? (transferBank ? `Transfer ${transferBank}` : "Transfer") : "",
    ].filter(Boolean);
    publishCustomerCart({
      lines: cart.map((line) => ({
        name: line.name,
        quantity: line.quantity,
        lineTotal: Number(line.unitPrice) * line.quantity,
      })),
      due,
      cashier: displayName,
      tendered,
      change,
      paymentMethod: methods.join(", "),
    });
  }, [cart, due, displayName, cash, card, transfer, transferBank, tendered, change]);

  const lineInput = useMemo(
    () =>
      cart.map((line) => ({
        productId: line.productId,
        variantId: line.variantId,
        quantity: String(line.quantity),
      })),
    [cart],
  );

  function changeQty(index: number, delta: number) {
    setCart((current) =>
      current
        .map((row, i) => {
          if (i !== index) return row;
          const next = row.quantity + delta;
          const onHand = stockAmount(row.quantityOnHand);
          if (delta > 0 && onHand != null && next > onHand) return row;
          return { ...row, quantity: next };
        })
        .filter((row) => row.quantity > 0),
    );
  }

  function addItem(item: Item) {
    if (outOfStock(item)) {
      setError(`${item.name} is out of stock.`);
      return;
    }
    setCart((current) => {
      const index = current.findIndex(
        (line) => line.productId === item.productId && line.variantId === item.variantId,
      );
      const onHand = stockAmount(item.quantityOnHand);
      if (index === -1) {
        if (onHand != null && onHand < 1) return current;
        return [...current, { ...item, quantity: 1 }];
      }
      const next = current[index].quantity + 1;
      if (onHand != null && next > onHand) return current;
      return current.map((line, i) => (i === index ? { ...line, quantity: next } : line));
    });
    setScan("");
    setHits([]);
    scanRef.current?.focus();
  }

  useEffect(() => {
    const term = scan.trim();
    if (!term) {
      setHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      search({ variables: { term }, fetchPolicy: "network-only" })
        .then((result) => {
          if (scanRef.current?.value.trim() !== term) return;
          setHits((result.data?.searchMartCatalog || []) as Item[]);
          setError("");
        })
        .catch((err) => setError(errorText(err)));
    }, 200);
    return () => window.clearTimeout(handle);
  }, [scan, search]);

  function markUnknown(code: string) {
    setUnknownBarcode(code);
    setHits([]);
    setError("Unknown product");
  }

  async function openSmartSetup(code = unknownBarcode || scan.trim()) {
    const barcode = code.trim();
    if (!barcode) return;
    setUnknownBarcode(barcode);
    setSmartOpen(true);
    setSmartError("");
    setSmartName("");
    setSmartPrice("");
    setSmartStock("");
    setSmartImageUrl("");
    setSmartFound(false);
    setSmartSource("");
    setSmartCategoryId("");
    setSmartCategoryQuery("");
    setSmartLoading(true);
    try {
      const result = await smartLookup({ variables: { code: barcode }, fetchPolicy: "network-only" });
      const message = resultError(result);
      if (message) {
        setSmartError(message);
        return;
      }
      const row = (result.data?.martSmartBarcodeLookup ?? result.data?.data?.martSmartBarcodeLookup) as
        | { barcode?: string; name?: string; imageUrl?: string; found?: boolean; source?: string }
        | undefined;
      setSmartName((row?.name || "").trim());
      setSmartImageUrl((row?.imageUrl || "").trim());
      setSmartFound(Boolean(row?.found));
      setSmartSource((row?.source || "").trim());
      if (!row?.found) {
        setSmartError("No internet match across food, beauty, and general product databases. Enter the name, price, and category.");
      }
    } catch (err) {
      setSmartError(errorText(err));
    } finally {
      setSmartLoading(false);
    }
  }

  async function saveSmartSetup() {
    const barcode = unknownBarcode.trim();
    const name = smartName.trim();
    const price = smartPrice.trim();
    if (!barcode) {
      setSmartError("Scan a barcode first.");
      return;
    }
    if (!name) {
      setSmartError("Enter a product name.");
      return;
    }
    if (!price || !(Number(price) > 0)) {
      setSmartError("Enter a selling price.");
      return;
    }
    if (!smartCategoryId) {
      setSmartError("Choose a category.");
      return;
    }
    const stock = smartStock.trim();
    if (stock && !(Number(stock) >= 0)) {
      setSmartError("Enter a valid stock quantity.");
      return;
    }
    setSmartSaving(true);
    setSmartError("");
    try {
      const result = await createSmartProduct({
        variables: {
          barcode,
          name,
          sellingPrice: price,
          categoryId: smartCategoryId,
          imageUrl: smartImageUrl || null,
          stockQuantity: stock || null,
        },
      });
      const message = resultError(result);
      const item = (result.data?.createMartSmartProduct?.item ??
        result.data?.data?.createMartSmartProduct?.item) as Item | undefined;
      if (message || !item?.productId) {
        setSmartError(message || "This product could not be saved.");
        return;
      }
      setSmartOpen(false);
      setUnknownBarcode("");
      setError("");
      const stockNote =
        item.trackInventory && item.quantityOnHand
          ? ` · stock ${item.quantityOnHand}`
          : "";
      setNotice(`${item.name} added to catalog${stockNote}`);
      addItem(item);
      void categoriesQuery.refetch();
    } catch (err) {
      setSmartError(errorText(err));
    } finally {
      setSmartSaving(false);
    }
  }

  async function onScan(event: FormEvent) {
    event.preventDefault();
    setError("");
    setUnknownBarcode("");
    const code = scan.trim();
    if (!code) return;
    try {
      const result = await lookup({ variables: { code }, fetchPolicy: "network-only" });
      const item = (result.data?.lookupMartBarcode ?? result.data?.data?.lookupMartBarcode) as Item | undefined;
      if (item?.productId) {
        addItem(item);
        return;
      }
    } catch {
      /* A typed name is not a barcode. Show the close name matches instead. */
    }
    try {
      const result = await search({ variables: { term: code }, fetchPolicy: "network-only" });
      const rows = (result.data?.searchMartCatalog || result.data?.data?.searchMartCatalog || []) as Item[];
      setHits(rows);
      if (rows.length === 1) {
        addItem(rows[0]);
        return;
      }
      if (rows.length === 0) {
        if (looksLikeBarcode(code)) markUnknown(code);
        else setError("Product not found");
      }
    } catch (err) {
      if (looksLikeBarcode(code)) markUnknown(code);
      else setError(errorText(err));
    }
  }

  function payments() {
    const rows = [
      { method: "cash", amount: cash || "0" },
      { method: "card", amount: card || "0", bankName: "" },
      { method: "transfer", amount: transfer || "0", bankName: transferBank },
    ].filter((row) => Number(row.amount) > 0);
    if (!rows.length && due > 0) return [{ method: "cash", amount: due.toFixed(2) }];
    return rows;
  }

  async function ensureDrawer() {
    if (drawerQuery.data?.currentMartDrawer) return;
    await openDrawer({ variables: drawerVars() });
    await drawerQuery.refetch();
  }

  async function pay() {
    if (working || itemCount < 1) return;
    setWorking("pay");
    setError("");
    setNotice("");
    try {
      await ensureDrawer();
      const result = await completeSale({
        variables: {
          lines: lineInput,
          payments: payments(),
          discount: String(discountValue),
          taxRate: String(taxRate || 0),
          heldSaleId: heldId,
          loyaltyPhone: loyaltyPhone.replace(/\D/g, "").length >= 7 ? loyalty?.phone || loyaltyPhone : "",
          redeemPoints: loyalty?.found ? redeemPoints || "0" : "0",
        },
      });
      const sale = (result.data?.completeMartSale?.sale ?? result.data?.data?.completeMartSale?.sale) as Sale;
      if (!sale?.receiptNumber) {
        setError("Payment did not complete.");
        return;
      }
      setReceipt(sale);
      setReceiptRecalled(false);
      setPrintsUsed(0);
      const fresh = await headerQuery.refetch();
      const latest = receiptSettings(fresh.data);
      const printed = await printMartReceipt(slipFor(sale, latest.footer, fresh.data));
      if (printed) setPrintsUsed(1);
      setCart([]);
      setHeldId(null);
      setCash("");
      setCard("");
      setTransfer("");
      setTransferBank("");
      shiftSalesQuery.refetch();
      setDiscount("0");
      setLoyaltyPhone("");
      setRedeemPoints("");
      setNotice(`Paid ${sale.receiptNumber}`);
      heldQuery.refetch();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setWorking(null);
    }
  }

  async function hold() {
    if (working || itemCount < 1) return;
    setWorking("hold");
    setError("");
    try {
      await ensureDrawer();
      const result = await holdTicket({
        variables: { lines: lineInput, discount: String(discountValue), heldSaleId: heldId },
      });
      const sale = result.data?.holdMartTicket?.sale ?? result.data?.data?.holdMartTicket?.sale;
      if (!sale?.receiptNumber) {
        setError("Could not hold this sale.");
        return;
      }
      setNotice(heldId ? `Updated ${sale.receiptNumber}` : `Held ${sale.receiptNumber}`);
      setCart([]);
      setHeldId(null);
      heldQuery.refetch();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setWorking(null);
    }
  }

  async function recall(saleId: string) {
    setHeldModal(false);
    setShiftSalesModal(false);
    setError("");
    try {
      const result = await recallSale({ variables: { saleId }, fetchPolicy: "network-only" });
      const sale = (result.data?.recallMartSale ?? result.data?.data?.recallMartSale) as Sale | undefined;
      if (!sale?.receiptNumber) {
        setError("This sale cannot be recalled.");
        return;
      }
      if (sale.status === "held") {
        setHeldId(sale.id);
        setCart(
          (sale.lines || []).map((line) => ({
            productId: line.productId,
            variantId: line.variantId,
            name: line.name,
            barcode: line.barcode,
            unitPrice: line.unitPrice,
            quantity: Number(line.quantity),
          })),
        );
        setNotice(`Recalled ${sale.receiptNumber}`);
        return;
      }
      setReceipt(sale);
      setReceiptRecalled(true);
      setPrintsUsed(1);
      setNotice(`Recalled ${sale.receiptNumber}`);
    } catch (err) {
      setError(errorText(err));
    }
  }

  function confirmTransfer() {
    const amount = Number(bankAmount);
    if (!bankPick) {
      setError("Select a bank.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter the transfer amount.");
      return;
    }
    setTransferBank(bankPick);
    setTransfer(amount.toFixed(2));
    setBankOpen(false);
    setError("");
  }

  function openReprint() {
    if (!receipt || printLimitReached) return;
    if (!receiptRecalled) {
      void printMartReceipt(slipFor(receipt)).then((printed) => {
        if (printed) setPrintsUsed((used) => used + 1);
      });
      return;
    }
    if (slipSettings.maxPrints < 2) {
      setError("A recalled receipt can be reprinted only when copies are set to 2.");
      return;
    }
    setReprintError("");
    setReprintPinReset((current) => current + 1);
    setReprintOpen(true);
  }

  async function submitReprint(pin: string) {
    if (!receipt || authorizingReprint) return;
    setReprintError("");
    try {
      const result = await authorizePin({ variables: { managerPin: pin } });
      const payload = result.data?.authorizeMartManagerPin ?? result.data?.data?.authorizeMartManagerPin;
      if (!payload?.success) {
        setReprintError(payload?.message || "Manager PIN was not accepted.");
        setReprintPinReset((current) => current + 1);
        return;
      }
      setReprintOpen(false);
      const printed = await printMartReceipt(slipFor(receipt));
      if (printed) setPrintsUsed((used) => used + 1);
    } catch (err) {
      setReprintError(errorText(err));
      setReprintPinReset((current) => current + 1);
    }
  }

  function openVoid() {
    if (!receipt?.id || voiding) return;
    setVoidError("");
    setVoidReason("");
    setVoidPin("");
    setVoidPinReset((current) => current + 1);
    setVoidOpen(true);
  }

  async function submitVoid() {
    if (!receipt?.id || voiding) return;
    const reason = voidReason.trim();
    if (!reason) {
      setVoidError("Enter a reason for this void.");
      return;
    }
    if (voidPin.length !== 4) {
      setVoidError("Enter the manager 4-digit PIN.");
      return;
    }
    setVoidError("");
    try {
      const result = await voidTicket({
        variables: { saleId: receipt.id, managerPin: voidPin, reason },
      });
      const message = resultError(result);
      const sale = (result.data?.voidMartTicket?.sale ?? result.data?.data?.voidMartTicket?.sale) as
        | { receiptNumber?: string; status?: string }
        | undefined;
      if (message || !sale || sale.status !== "voided") {
        setVoidError(message || "This sale cannot be voided.");
        setVoidPin("");
        setVoidPinReset((current) => current + 1);
        return;
      }
      setNotice(`${sale.receiptNumber || receipt.receiptNumber} voided`);
      setVoidOpen(false);
      closeReceipt();
    } catch (err) {
      setVoidError(errorText(err));
      setVoidPin("");
      setVoidPinReset((current) => current + 1);
    }
  }

  return (
    <div className="shell">
      <header className="top">
        <div className="till-brand">
          <img src="/icon.png" alt="" />
          <strong>StayView Mart</strong>
        </div>
        <div className="row no-print">
          {!drawer ? (
            <>
              <input
                value={tillNumber}
                onChange={(event) => setTillNumber(event.target.value.toUpperCase())}
                placeholder="Till #"
                aria-label="Till number"
                className="till-id-input"
              />
              <input
                value={tillName}
                onChange={(event) => setTillName(event.target.value)}
                placeholder="Till name"
                aria-label="Till name"
                className="till-id-input"
              />
              <input value={floatAmount} onChange={(event) => setFloatAmount(event.target.value)} placeholder="Opening float" />
              <button
                className="icon-btn"
                type="button"
                aria-label="Open drawer"
                title="Open drawer"
                onClick={async () => {
                  try {
                    setError("");
                    await openDrawer({ variables: drawerVars() });
                    await drawerQuery.refetch();
                  } catch (err) {
                    setError(errorText(err));
                  }
                }}
                disabled={opening}
              >
                <HeaderIcon name="drawer" />
              </button>
            </>
          ) : (
            <>
              {activeTillLabel ? <span className="till-chip" title="This till">{activeTillLabel}</span> : null}
              <button
                className="icon-btn"
                type="button"
                aria-label="End shift"
                title="End shift"
                onClick={() => {
                  setCountedCash("0");
                  setShiftError("");
                  setShiftOpen(true);
                }}
                disabled={closing}
              >
                <HeaderIcon name="end" />
              </button>
            </>
          )}
          <button
            className="text-btn"
            type="button"
            onClick={openCustomerDisplay}
          >
            Customer screen
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label="Lock"
            title="Lock"
            onClick={() => {
              sessionStorage.setItem(LOCK_KEY, "1");
              setPinError("");
              setPinReset((value) => value + 1);
              setLocked(true);
            }}
          >
            <HeaderIcon name="lock" />
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => {
              sessionStorage.removeItem(LOCK_KEY);
              clearSession();
              router.replace(propertyPath("/login"));
            }}
          >
            <HeaderIcon name="out" />
          </button>
          <NightToggle />
        </div>
        <div className="who-menu">
          <div className="who">
            {photoUrl ? (
              <img className="avatar" src={photoUrl} alt="" />
            ) : (
              <span className="avatar" aria-hidden="true">{initials || "M"}</span>
            )}
            <span className="who-name">{displayName}</span>
          </div>
        </div>
      </header>

      <main className="till">
        <section className="panel scan">
          <form onSubmit={onScan} className="scan-form">
            <label className="scan-field">
              Scan or search
              <input
                ref={scanRef}
                value={scan}
                onChange={(event) => {
                  setScan(event.target.value);
                  if (unknownBarcode) setUnknownBarcode("");
                }}
                placeholder="Type a product name or scan a barcode"
                autoFocus
              />
            </label>
            <div className="scan-tools no-print">
            <button className="primary" type="submit">Add</button>
              <button
                className="ghost"
                type="button"
                onClick={() => {
                  setHeldModal(true);
                  void heldQuery.refetch();
                }}
              >
                Held{heldTickets.length ? ` (${heldTickets.length})` : ""}
              </button>
              <button
                className="ghost"
                type="button"
                onClick={() => {
                  setShiftSalesModal(true);
                  void shiftSalesQuery.refetch();
                }}
              >
                Shift
              </button>
             
            </div>
          </form>
          <div className="hits">
            {hits.map((item) => (
              <button
                className={outOfStock(item) ? "hit out" : "hit"}
                type="button"
                key={`${item.productId}-${item.variantId || ""}`}
                disabled={outOfStock(item)}
                onClick={() => addItem(item)}
              >
                <span>
                  <strong>{item.name}</strong>
                  <br />
                  <small>
                    {[item.barcode || item.unitOfMeasure, stockText(item.quantityOnHand)].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <span>{money(Number(item.unitPrice))}</span>
              </button>
            ))}
          </div>
          <p className="error">{error}</p>
          {unknownBarcode ? (
            <div className="unknown-barcode no-print">
              <p>
                <strong>Unknown</strong> · {unknownBarcode}
              </p>
              <button className="primary" type="button" onClick={() => void openSmartSetup(unknownBarcode)}>
                Smart setup
              </button>
            </div>
          ) : null}
          <p className="ok">{notice}</p>
          {receipt ? (
            <div className="receipt" id="receipt">
              <div className="receipt-bar no-print">
                <strong>Receipt</strong>
                <button className="receipt-close" type="button" aria-label="Close receipt" onClick={closeReceipt}>
                  ×
                </button>
              </div>
              <pre className="receipt-slip">{slipFor(receipt)}</pre>
              <div className="receipt-actions no-print">
                <button
                  className="ghost"
                  type="button"
                  disabled={printLimitReached || (receiptRecalled && slipSettings.maxPrints < 2)}
                  onClick={openReprint}
                >
                  {receiptRecalled ? "Reprint receipt" : "Print receipt"}
                </button>
                <button className="danger" type="button" onClick={openVoid} disabled={voiding}>
                  Void with manager PIN
                </button>
              </div>
            </div>
          ) : null}
          {receipt ? null : categoryId ? (
            <>
              <div className="category-bar">
                <button
                  className="back-arrow"
                  type="button"
                  aria-label="Back to categories"
                  title="Back to categories"
                  onClick={() => { setCategoryId(""); setCategoryName(""); }}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </button>
                <h3>{categoryName}</h3>
              </div>
              <div className="hits">
                {categoryProductsQuery.loading ? <p>Loading products…</p> : null}
                {(categoryProductsQuery.data?.martCategoryProducts || categoryProductsQuery.data?.data?.martCategoryProducts || []).map((item: Item) => (
                  <button
                    className={outOfStock(item) ? "hit out" : "hit"}
                    type="button"
                    key={`${item.productId}-${item.variantId || ""}`}
                    disabled={outOfStock(item)}
                    onClick={() => addItem(item)}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <br />
                      <small>
                        {[item.barcode || item.unitOfMeasure, stockText(item.quantityOnHand)].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span>{money(Number(item.unitPrice))}</span>
                  </button>
                ))}
                {!categoryProductsQuery.loading &&
                (categoryProductsQuery.data?.martCategoryProducts || categoryProductsQuery.data?.data?.martCategoryProducts || []).length === 0 ? (
                  <p>No products in this category.</p>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <h3>Categories</h3>
              <div className="holds">
                {(categoriesQuery.data?.martCategories || categoriesQuery.data?.data?.martCategories || []).map(
                  (category: { id: string; name: string }) => (
                    <button
                      className="hit"
                      type="button"
                      key={category.id}
                      onClick={() => {
                        setCategoryId(category.id);
                        setCategoryName(category.name);
                        void loadCategoryProducts({ variables: { categoryId: category.id } });
                      }}
                    >
                      <span>{category.name}</span>
                    </button>
                  ),
                )}
              </div>
              {!(categoriesQuery.data?.martCategories || categoriesQuery.data?.data?.martCategories || []).length && !categoriesQuery.loading ? (
                <p>No categories yet.</p>
              ) : null}
            </>
          )}
        </section>

        <section className="panel pay">
          <h2>Cart ({itemCountLabel})</h2>
          <div className="cart">
            {cart.length === 0 ? <p>Scan an item to start the sale.</p> : null}
            {cart.map((line, index) => (
              <div className="line" key={`${line.productId}-${index}`}>
                <span>
                  <strong>{line.name}</strong>
                  <br />
                  <small>
                    {money(Number(line.unitPrice))}
                    {stockText(line.quantityOnHand) ? ` · ${stockText(line.quantityOnHand)}` : ""}
                  </small>
                </span>
                <div className="qty">
                  <button type="button" aria-label={`Decrease ${line.name}`} onClick={() => changeQty(index, -1)}>
                    −
                  </button>
                  <strong>{line.quantity}</strong>
                  <button
                    type="button"
                    aria-label={`Increase ${line.name}`}
                    disabled={(() => {
                      const onHand = stockAmount(line.quantityOnHand);
                      return onHand != null && line.quantity >= onHand;
                    })()}
                    onClick={() => changeQty(index, 1)}
                  >
                    +
                  </button>
                </div>
                <strong>{money(Number(line.unitPrice) * line.quantity)}</strong>
              </div>
            ))}
          </div>
          <div className="totals">
            <span>Subtotal</span><span>{money(subtotal)}</span>
            <label>Discount</label>
            <input value={discount} onChange={(event) => setDiscount(event.target.value)} />
            <label>Loyalty phone</label>
            <input
              value={loyaltyPhone}
              placeholder="Optional"
              onChange={(event) => {
                const next = event.target.value;
                setLoyaltyPhone(next);
                const digits = next.replace(/\D/g, "");
                if (digits.length >= 10) lookupLoyalty({ variables: { phone: next } });
              }}
              onBlur={() => {
                if (loyaltyPhone.replace(/\D/g, "").length >= 7) {
                  lookupLoyalty({ variables: { phone: loyaltyPhone } });
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && loyaltyPhone.replace(/\D/g, "").length >= 7) {
                  event.preventDefault();
                  lookupLoyalty({ variables: { phone: loyaltyPhone } });
                }
              }}
            />
            <span>Points</span>
            <span>
              {loyalty?.found
                ? `${pointText(loyalty.points)}${loyalty.name ? ` · ${loyalty.name}` : ""}${
                    salePoints > 0 ? ` · +${pointText(String(salePoints))} this sale` : ""
                  }`
                : loyalty?.active === false
                  ? "Loyalty is off"
                  : "0"}
            </span>
            <label>Redeem points</label>
            <input value={redeemPoints} onChange={(event) => setRedeemPoints(event.target.value)} />
            {redeemMoney > 0 ? (
              <>
                <span>Points discount</span>
                <span>{money(redeemMoney)}</span>
              </>
            ) : null}
            <span>Tax{taxInfo?.label ? ` (${taxInfo.label})` : ""}</span>
            <span>{money(tax)}</span>
            <span>Due</span><span className="due">{money(due)}</span>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <label>Cash<input value={cash} onChange={(event) => setCash(event.target.value)} disabled={itemCount < 1} /></label>
            <label>Card<input value={card} onChange={(event) => setCard(event.target.value)} disabled={itemCount < 1} /></label>
            <label>
              Transfer
              <button
                className="field-btn"
                type="button"
                disabled={itemCount < 1 || !hasBanks}
                title={hasBanks ? "Select bank" : "Add a bank in Mart setup first"}
                onClick={() => {
                  if (itemCount < 1 || !hasBanks) return;
                  setBankPick(transferBank);
                  setBankAmount(transfer);
                  setBankOpen(true);
                }}
              >
                {transferBank && Number(transfer) > 0 ? transferBank : "Select bank"}
              </button>
            </label>
          </div>
          {transferBank && Number(transfer) > 0 ? (
            <p>
              {transferBank} · {money(Number(transfer))}
              <button
                className="ghost"
                type="button"
                disabled={itemCount < 1}
                onClick={() => {
                  setTransfer("");
                  setTransferBank("");
                }}
              >
                Remove
              </button>
            </p>
          ) : null}
          <p>Tendered {money(tendered)} · Change {money(change)}</p>
          <div className="actions">
            <button className="primary" type="button" disabled={itemCount < 1 || working !== null} onClick={pay}>
              {working === "pay" ? "Taking payment…" : "Take payment"}
            </button>
            <button className="ghost" type="button" disabled={itemCount < 1 || working !== null} onClick={hold}>
              {working === "hold" ? "Holding…" : "Hold"}
            </button>
          </div>
          <p className="error">{error}</p>
          <p className="ok">{notice}</p>
        </section>
      </main>
      {bankOpen ? (
        <div className="modal-back" role="presentation">
          <div className="modal bank-modal" role="dialog" aria-labelledby="bank-title">
            <h2 id="bank-title">Transfer</h2>
            <p>Select the bank and enter the amount.</p>
            <div className="bank-grid">
              {banks.map((bank) => (
                <button
                  className={bankPick === bank.name ? "bank-card on" : "bank-card"}
                  type="button"
                  key={bank.id}
                  onClick={() => setBankPick(bank.name)}
                >
                  <strong>{bank.name}</strong>
                  {bank.accountNumber ? <small>{bank.accountNumber}</small> : null}
                </button>
              ))}
            </div>
            {!hasBanks ? <p>Add transfer banks in Mart setup.</p> : null}
            <label>
              Amount
              <input
                value={bankAmount}
                onChange={(event) => setBankAmount(event.target.value)}
                inputMode="decimal"
                autoFocus
                disabled={!hasBanks}
              />
            </label>
            <div className="actions">
              <button className="ghost" type="button" onClick={() => setBankOpen(false)}>
                Cancel
              </button>
              <button className="primary" type="button" onClick={confirmTransfer} disabled={!hasBanks || !bankPick}>
                Use this bank
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {reprintOpen && receipt ? (
        <div className="modal-back" role="presentation">
          <div className="modal void-modal" role="dialog" aria-labelledby="reprint-title">
            <h2 id="reprint-title">Reprint receipt</h2>
            <p>{receipt.receiptNumber}</p>
            <p>Enter the manager 4-digit PIN.</p>
            {reprintError ? <p className="error">{reprintError}</p> : null}
            <PinDigits
              disabled={authorizingReprint}
              hasError={Boolean(reprintError)}
              resetKey={reprintPinReset}
              onEdit={() => setReprintError("")}
              onComplete={(value) => {
                void submitReprint(value);
              }}
            />
            <div className="actions">
              <button className="ghost" type="button" onClick={() => setReprintOpen(false)} disabled={authorizingReprint}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {smartOpen ? (
        <div className="modal-back" role="presentation">
          <div className="modal smart-modal" role="dialog" aria-labelledby="smart-title">
            <h2 id="smart-title">Smart setup</h2>
            <p className="smart-code">Barcode {unknownBarcode}</p>
            {smartLoading ? <p>Looking up food, beauty, and general product databases…</p> : null}
            {!smartLoading && smartImageUrl ? <img className="smart-thumb" src={smartImageUrl} alt="" /> : null}
            {!smartLoading && smartFound && smartSource ? (
              <p className="smart-source">Matched via {smartSourceLabel(smartSource)}</p>
            ) : null}
            {!smartLoading && !smartFound && !smartError ? (
              <p>No internet match. Enter the name, price, and category.</p>
            ) : null}
            <label>
              Product name
              <input
                value={smartName}
                onChange={(event) => {
                  setSmartName(event.target.value);
                  setSmartError("");
                }}
                disabled={smartLoading || smartSaving}
                placeholder="Product name"
              />
            </label>
            <label>
              Selling price
              <input
                value={smartPrice}
                onChange={(event) => {
                  setSmartPrice(event.target.value);
                  setSmartError("");
                }}
                inputMode="decimal"
                disabled={smartLoading || smartSaving}
                placeholder="0.00"
              />
            </label>
            <label>
              Stock quantity
              <input
                value={smartStock}
                onChange={(event) => {
                  setSmartStock(event.target.value);
                  setSmartError("");
                }}
                inputMode="numeric"
                disabled={smartLoading || smartSaving}
                placeholder="0"
              />
            </label>
            <label>
              Category
              <input
                value={smartCategoryQuery}
                onChange={(event) => {
                  setSmartCategoryQuery(event.target.value);
                  setSmartError("");
                }}
                disabled={smartLoading || smartSaving}
                placeholder="Search category"
              />
            </label>
            <div className="smart-categories">
              {(categoriesQuery.data?.martCategories || categoriesQuery.data?.data?.martCategories || [])
                .filter((category: { id: string; name: string }) => {
                  const term = smartCategoryQuery.trim().toLowerCase();
                  if (!term) return true;
                  return category.name.toLowerCase().includes(term);
                })
                .slice(0, 8)
                .map((category: { id: string; name: string }) => (
                  <button
                    className={smartCategoryId === category.id ? "hit on" : "hit"}
                    type="button"
                    key={category.id}
                    disabled={smartLoading || smartSaving}
                    onClick={() => {
                      setSmartCategoryId(category.id);
                      setSmartCategoryQuery(category.name);
                      setSmartError("");
                    }}
                  >
                    <span>{category.name}</span>
                  </button>
                ))}
            </div>
            {smartError ? <p className="error">{smartError}</p> : null}
            <div className="actions">
              <button
                className="ghost"
                type="button"
                onClick={() => setSmartOpen(false)}
                disabled={smartSaving}
              >
                Cancel
              </button>
              <button
                className="primary"
                type="button"
                onClick={() => void saveSmartSetup()}
                disabled={smartLoading || smartSaving}
              >
                {smartSaving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {voidOpen && receipt ? (
        <div className="modal-back" role="presentation">
          <div className="modal void-modal" role="dialog" aria-labelledby="void-title">
            <h2 id="void-title">Void sale</h2>
            <p>{receipt.receiptNumber}</p>
            <p>Amount to void</p>
            <p className="due">{money(Number(receipt.total))}</p>
            <label className="void-reason">
              Reason for void
              <textarea
                value={voidReason}
                onChange={(event) => {
                  setVoidReason(event.target.value);
                  setVoidError("");
                }}
                rows={3}
                maxLength={500}
                placeholder="Why is this sale being voided?"
                disabled={voiding}
              />
            </label>
            <p>Enter the manager 4-digit PIN.</p>
            {voidError ? <p className="error">{voidError}</p> : null}
            <PinDigits
              disabled={voiding}
              hasError={Boolean(voidError)}
              resetKey={voidPinReset}
              onEdit={() => {
                setVoidError("");
                setVoidPin("");
              }}
              onComplete={(value) => setVoidPin(value)}
            />
            {voiding ? <p>Voiding…</p> : null}
            <div className="actions">
              <button className="ghost" type="button" onClick={() => setVoidOpen(false)} disabled={voiding}>
                Cancel
              </button>
              <button className="danger" type="button" onClick={() => void submitVoid()} disabled={voiding}>
                Void sale
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {heldModal ? (
        <div className="modal-back" role="presentation" onClick={() => setHeldModal(false)}>
          <div className="modal ticket-modal" role="dialog" aria-label="Held tickets" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h2>Held tickets</h2>
              <button className="receipt-close" type="button" aria-label="Close" onClick={() => setHeldModal(false)}>
                ×
              </button>
            </div>
            {heldTickets.length === 0 ? (
              <p className="ticket-empty">No held tickets</p>
            ) : (
              <div className="ticket-grid">
                {heldTickets.map((sale) => {
                  const when = ticketWhen(sale.createdAt);
                  return (
                    <button
                      className="ticket-card"
                      type="button"
                      key={sale.id}
                      onClick={() => void recall(sale.id)}
                    >
                      <strong>{money(Number(sale.total))}</strong>
                      <span>{sale.receiptNumber}</span>
                      {when ? <small>{when}</small> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
      {shiftSalesModal ? (
        <div className="modal-back" role="presentation" onClick={() => setShiftSalesModal(false)}>
          <div className="modal ticket-modal" role="dialog" aria-label="Shift sales" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h2>Items sold on shift</h2>
              <button className="receipt-close" type="button" aria-label="Close" onClick={() => setShiftSalesModal(false)}>
                ×
              </button>
            </div>
            {shiftSales.length === 0 ? (
              <p className="ticket-empty">No items sold on this shift</p>
            ) : (
              <div className="ticket-grid">
                {shiftSales.map((sale) => {
                  const when = ticketWhen(sale.createdAt);
                  return (
                    <button
                      className="ticket-card"
                      type="button"
                      key={sale.id}
                      onClick={() => void recall(sale.id)}
                    >
                      <strong>{money(Number(sale.total))}</strong>
                      <span>{sale.receiptNumber}</span>
                      {when ? <small>{when}</small> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
      {shiftOpen ? (
        <div className="modal-back" role="presentation">
          <form
            className="modal"
            onSubmit={async (event) => {
              event.preventDefault();
              setShiftError("");
              try {
                await closeDrawer({ variables: { closingCash: countedCash || "0" } });
                setShiftOpen(false);
                setNotice("Shift ended");
                drawerQuery.refetch();
                heldQuery.refetch();
                shiftSalesQuery.refetch();
              } catch (err) {
                setShiftError(errorText(err));
              }
            }}
          >
            <h2>Counted cash in the drawer</h2>
            <p>Enter the cash you counted before the shift closes.</p>
            <label>
              Counted cash
              <input
                value={countedCash}
                onChange={(event) => setCountedCash(event.target.value)}
                inputMode="decimal"
                autoFocus
              />
            </label>
            <p className="error">{shiftError}</p>
            <div className="actions">
              <button className="ghost" type="button" onClick={() => setShiftOpen(false)} disabled={closing}>
                Cancel
              </button>
              <button className="primary" type="submit" disabled={closing}>
                {closing ? "Ending shift…" : "End shift"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {locked ? (
        <div className="lock">
          <div className="lock-card">
            <div className="lock-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
            </div>
            <h2>Screen locked</h2>
            <p>Enter your 4-digit PIN to unlock and continue.</p>
            <p className="lock-name">{displayName}</p>
            {pinError ? <p className="error">{pinError}</p> : null}
            <PinDigits
              disabled={unlocking}
              hasError={Boolean(pinError)}
              resetKey={pinReset}
              onEdit={() => setPinError("")}
              onComplete={async (value) => {
                try {
                  const result = await unlockTill({ variables: { userPin: value } });
                  const payload = result.data?.unlockMartTill;
                  if (payload?.success) {
                    sessionStorage.removeItem(LOCK_KEY);
                    setLocked(false);
                    setPinError("");
                    return;
                  }
                  setPinError(payload?.message || "Invalid PIN. Please try again.");
                  setPinReset((current) => current + 1);
                } catch (err) {
                  setPinError(errorText(err));
                  setPinReset((current) => current + 1);
                }
              }}
            />
            {unlocking ? <p>Validating PIN...</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
