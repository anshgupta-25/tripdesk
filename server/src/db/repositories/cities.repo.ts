import { db } from '../connection';

export interface City {
  id: number;
  name: string;
  state: string;
  aliases: string[];
}

interface CityRow {
  id: number;
  name: string;
  state: string;
  aliases_json: string;
}

const toCity = (row: CityRow): City => ({ ...row, aliases: JSON.parse(row.aliases_json) as string[] });

export function listCities(): City[] {
  return (db.prepare('SELECT * FROM cities ORDER BY name').all() as CityRow[]).map(toCity);
}

export function getCityById(id: number): City | undefined {
  const row = db.prepare('SELECT * FROM cities WHERE id = ?').get(id) as CityRow | undefined;
  return row ? toCity(row) : undefined;
}
