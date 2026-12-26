import suppliesData from './supplies.json';
import { SupplyCatalog } from '../../src/model/cookbook';

export const supplyCatalog = new SupplyCatalog(suppliesData);
