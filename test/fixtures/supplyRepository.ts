import suppliesData from './supplies.json';
import { SupplyCatalog } from '../../src/model/supply';

export const supplyCatalog = new SupplyCatalog(suppliesData);
