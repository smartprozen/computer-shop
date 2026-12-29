import type Database from 'better-sqlite3';
import { getSetting } from './db';

export type ShopSettings = {
  name: string;
  nameEn: string;
  tagline: string;
  phone: string;
  address: string;
  logoUrl: string;
  accent: string;
  currency: string;
  disclaimer: string;
  maintenanceMode: boolean;
};

export function getShopSettings(db: Database.Database): ShopSettings {
  return {
    name: getSetting(db, 'shop_name') || 'কম্পিউটার শপ',
    nameEn: getSetting(db, 'shop_name_en') || 'Computer Shop',
    tagline: getSetting(db, 'shop_tagline') || '',
    phone: getSetting(db, 'shop_phone') || '',
    address: getSetting(db, 'shop_address') || '',
    logoUrl: getSetting(db, 'shop_logo_url') || '',
    accent: /^#[0-9a-fA-F]{6}$/.test(getSetting(db, 'theme_accent') || '') ? (getSetting(db, 'theme_accent') as string) : '#0d9488',
    currency: getSetting(db, 'currency') || '৳',
    disclaimer:
      getSetting(db, 'legal_disclaimer') ||
      'আমরা শুধু আবেদন প্রস্তুত ও সহায়তা করি; অনুমোদনের নিশ্চয়তা দিই না। ফি ও নিয়ম সরকারি পোর্টাল থেকে যাচাই করুন।',
    maintenanceMode: getSetting(db, 'maintenance_mode') === '1',
  };
}

export type ServiceCard = {
  id: number;
  slug: string;
  name_bn: string;
  name_en: string;
  description_bn: string;
  description_en: string;
  fee_verified: 'verified' | 'verify_on_portal' | 'shop_set';
  portal_url: string;
  portal_label: string;
  icon: string;
};

export type ServiceItem = {
  id: number;
  kind: 'document' | 'step' | 'note';
  text_bn: string;
  text_en: string;
  required: number;
};

export type ServiceDetail = ServiceCard & {
  fee_note: string;
  fee_note_en: string;
  processing_note: string;
  processing_note_en: string;
  last_checked_at: string;
  items: ServiceItem[];
};

export function listActiveServices(db: Database.Database): ServiceCard[] {
  return db
    .prepare(
      `SELECT id, slug, name_bn, name_en, description_bn, description_en, fee_verified, portal_url, portal_label, icon
       FROM services WHERE is_active = 1 ORDER BY sort_order, id`
    )
    .all() as ServiceCard[];
}

export function getServiceBySlug(db: Database.Database, slug: string): ServiceDetail | null {
  const svc = db
    .prepare(
      `SELECT id, slug, name_bn, name_en, description_bn, description_en, fee_verified, portal_url, portal_label, icon,
              fee_note, fee_note_en, processing_note, processing_note_en, last_checked_at
       FROM services WHERE slug = ? AND is_active = 1`
    )
    .get(slug) as Omit<ServiceDetail, 'items'> | undefined;
  if (!svc) return null;
  const items = db
    .prepare('SELECT id, kind, text_bn, text_en, required FROM service_items WHERE service_id = ? ORDER BY sort_order, id')
    .all(svc.id) as ServiceItem[];
  return { ...svc, items };
}

export const FEE_BADGE: Record<string, { label: string; className: string }> = {
  verified: { label: 'যাচাইকৃত ফি', className: 'bg-green-100 text-green-800' },
  verify_on_portal: { label: 'পোর্টালে যাচাই করুন', className: 'bg-amber-100 text-amber-800' },
  shop_set: { label: 'দোকানের নির্ধারিত মূল্য', className: 'bg-sky-100 text-sky-800' },
};
