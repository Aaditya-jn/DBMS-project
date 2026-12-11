import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_ORGANIZATIONS = [
  {
    name: 'Public Works Department (PWD)',
    code: 'PWD',
    category_specialty: 'Roads',
    contact_email: 'dispatch@pwd.civic.gov',
    contact_phone: '+91-11-2340-1100',
    head_officer: 'Er. Rajeshwari Verma',
    zone: 'All City Zones',
  },
  {
    name: 'Municipal Water & Sewage Board',
    code: 'MWSB',
    category_specialty: 'Water Supply',
    contact_email: 'control@waterboard.civic.gov',
    contact_phone: '+91-11-2340-2200',
    head_officer: 'Er. Arvind Kulkarni',
    zone: 'North & Central',
  },
  {
    name: 'City Electrical & Streetlight Authority',
    code: 'CESA',
    category_specialty: 'Electricity',
    contact_email: 'grid@cesa.civic.gov',
    contact_phone: '+91-11-2340-3300',
    head_officer: 'Meera Nair',
    zone: 'All City Zones',
  },
  {
    name: 'Solid Waste & Sanitation Corporation',
    code: 'SWSC',
    category_specialty: 'Sanitation',
    contact_email: 'ops@swsc.civic.gov',
    contact_phone: '+91-11-2340-4400',
    head_officer: 'Vikramaditya Rao',
    zone: 'South & East',
  },
  {
    name: 'Civic Safety & Enforcement Directorate',
    code: 'CSED',
    category_specialty: 'Public Safety',
    contact_email: 'safety@csed.civic.gov',
    contact_phone: '+91-11-2340-5500',
    head_officer: 'Dr. Kavita Joshi',
    zone: 'All City Zones',
  },
];

export async function initDb(db) {
  const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');
  const schemaSql = await fs.readFile(schemaPath, 'utf8');
  await db.query(schemaSql);

  const { rows } = await db.query('SELECT COUNT(*)::int AS count FROM government_organizations');
  if (rows[0].count === 0) {
    for (const org of DEFAULT_ORGANIZATIONS) {
      await db.query(
        `INSERT INTO government_organizations
          (name, code, category_specialty, contact_email, contact_phone, head_officer, zone, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         ON CONFLICT (code) DO NOTHING`,
        [
          org.name,
          org.code,
          org.category_specialty,
          org.contact_email,
          org.contact_phone,
          org.head_officer,
          org.zone,
        ]
      );
    }
  }
}
