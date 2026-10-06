import { SoapClient } from '../ews/soap-client.js';
import {
  buildGetUserConfiguration,
  buildUpdateUserConfiguration,
} from '../ews/soap-builder.js';
import {
  parseSoapResponse,
  extractResponseMessage,
  parseCategoryList,
  buildCategoryListXml,
} from '../ews/soap-parser.js';
import { SOAP_ACTIONS } from '../ews/types.js';
import { logger } from '../logger.js';
import crypto from 'crypto';
import { getCategoryColorCode, getCategoryColorName, CategoryColorName } from '../category-colors.js';

// Public interface for client
export interface Category {
  name: string;
  color: CategoryColorName;
}

// Internal interface for full category data from EWS
interface FullCategory {
  name: string;
  color: number;
  guid: string;
  usageCount?: number;
  lastSessionUsed?: number;
  lastTimeUsed?: string;
  lastTimeUsedNotes?: string;
  lastTimeUsedJournal?: string;
  lastTimeUsedContacts?: string;
  lastTimeUsedTasks?: string;
  lastTimeUsedCalendar?: string;
  lastTimeUsedMail?: string;
  keyboardShortcut?: number;
  renameOnFirstUse?: number;
}

export class CategoryTools {
  constructor(private client: SoapClient) {}

  private async listCategoriesFull(mailbox?: string): Promise<{ categories: FullCategory[]; lastSavedSession: number; lastSavedTime: string }> {
    logger.debug(`[CategoryTools] listCategoriesFull called`);
    
    try {
      const soapBody = buildGetUserConfiguration(mailbox);
      const response = await this.client.send(soapBody, SOAP_ACTIONS.GetUserConfiguration);
      const parsed = parseSoapResponse(response);
      const msg = extractResponseMessage(parsed, 'GetUserConfiguration');
      const result = parseCategoryList(msg);
      return result;
    } catch (error: any) {
      if (error.message?.includes('ErrorItemNotFound') || error.message?.includes('not found in the store')) {
        return { categories: [], lastSavedSession: 0, lastSavedTime: '' };
      }
      throw error;
    }
  }

  async listCategories(mailbox?: string): Promise<{ categories: Category[] }> {
    const { categories } = await this.listCategoriesFull(mailbox);
    const simplifiedCategories: Category[] = categories.map(cat => ({
      name: cat.name,
      color: getCategoryColorName(cat.color),
    }));
    return { categories: simplifiedCategories };
  }

  async manageCategories(args: {
    action: 'add' | 'remove' | 'rename' | 'change_color';
    category_name: string;
    new_name?: string;
    color?: string;
    mailbox?: string;
  }): Promise<any> {
    logger.debug(`[CategoryTools] manageCategories called with action: ${args.action}`);

    const { categories, lastSavedSession, lastSavedTime } = await this.listCategoriesFull(args.mailbox);
    let updatedCategories = [...categories];

    switch (args.action) {
      case 'add': {
        if (categories.some(c => c.name === args.category_name)) {
          throw new Error(`Category '${args.category_name}' already exists`);
        }
        const newCategory: FullCategory = {
          name: args.category_name,
          color: args.color ? getCategoryColorCode(args.color) : -1,
          guid: `{${crypto.randomUUID().toUpperCase()}}`,
          usageCount: 0,
          lastSessionUsed: 0,
          renameOnFirstUse: 1,
          keyboardShortcut: 0,
          lastTimeUsedNotes: '1601-01-01T00:00:00.000',
          lastTimeUsedJournal: '1601-01-01T00:00:00.000',
          lastTimeUsedContacts: '1601-01-01T00:00:00.000',
          lastTimeUsedTasks: '1601-01-01T00:00:00.000',
          lastTimeUsedCalendar: '1601-01-01T00:00:00.000',
          lastTimeUsedMail: '1601-01-01T00:00:00.000',
          lastTimeUsed: '1601-01-01T00:00:00.000',
        };
        updatedCategories.push(newCategory);
        break;
      }
      case 'remove': {
        const index = categories.findIndex(c => c.name === args.category_name);
        if (index === -1) throw new Error(`Category '${args.category_name}' not found`);
        updatedCategories.splice(index, 1);
        break;
      }
      case 'rename': {
        if (!args.new_name) throw new Error('new_name is required for rename action');
        const category = categories.find(c => c.name === args.category_name);
        if (!category) throw new Error(`Category '${args.category_name}' not found`);
        if (categories.some(c => c.name === args.new_name)) throw new Error(`Category '${args.new_name}' already exists`);
        category.name = args.new_name;
        break;
      }
      case 'change_color': {
        if (!args.color) throw new Error('color is required for change_color action');
        const category = categories.find(c => c.name === args.category_name);
        if (!category) throw new Error(`Category '${args.category_name}' not found`);
        const oldColorCode = category.color;
        category.color = getCategoryColorCode(args.color);
        (category as any)._oldColorCode = oldColorCode;
        break;
      }
    }

    const newLastSavedSession = lastSavedSession + 1;
    const newLastSavedTime = new Date().toISOString().replace(/\.\d{3}Z$/, '');
    const xmlData = buildCategoryListXml(updatedCategories, newLastSavedSession, newLastSavedTime);
    const base64Data = Buffer.from(xmlData, 'utf8').toString('base64');
    const soapBody = buildUpdateUserConfiguration(base64Data, args.mailbox);
    await this.client.send(soapBody, SOAP_ACTIONS.UpdateUserConfiguration);

    switch (args.action) {
      case 'add': {
        const addedCategory = updatedCategories.find(c => c.name === args.category_name);
        return { category: { name: addedCategory!.name, color: getCategoryColorName(addedCategory!.color) } };
      }
      case 'remove':
        return { old_name: args.category_name };
      case 'rename':
        return { old_name: args.category_name, new_name: args.new_name };
      case 'change_color': {
        const updatedCategory = updatedCategories.find(c => c.name === args.category_name);
        const oldColorCode = (updatedCategory as any)._oldColorCode;
        return { name: args.category_name, old_color: getCategoryColorName(oldColorCode), new_color: getCategoryColorName(updatedCategory!.color) };
      }
    }
  }
}
