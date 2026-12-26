import suppliesData from './supplies.json';
import { SupplyCatalog } from '../../src/model/cookbook/supply';

export const supplyCatalog = new SupplyCatalog(suppliesData);
