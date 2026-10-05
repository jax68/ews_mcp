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
import { getCategoryColorCode, getCategoryColorName, CategoryColorName } from '../utils/category-colors.js';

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

  /**
   * Get list of all categories from master list (internal use - returns full data)
   */
  private async listCategoriesFull(mailbox?: string): Promise<{ categories: FullCategory[]; lastSavedSession: number; lastSavedTime: string }> {
    logger.debug(`[CategoryTools] listCategoriesFull called`);
    
    try {
      logger.debug(`[CategoryTools] Step 1: Building SOAP request`);
      const soapBody = buildGetUserConfiguration(mailbox);
      logger.debug(`[CategoryTools] Step 2: SOAP request built, sending to EWS`);
      
      const response = await this.client.send(soapBody, SOAP_ACTIONS.GetUserConfiguration);
      logger.debug(`[CategoryTools] Step 3: Response received, length: ${response.length}`);
      
      logger.debug(`[CategoryTools] Step 4: Parsing SOAP response`);
      const parsed = parseSoapResponse(response);
      logger.debug(`[CategoryTools] Step 5: Parsed response, keys: ${Object.keys(parsed).join(', ')}`);
      
      logger.debug(`[CategoryTools] Step 6: Extracting response message`);
      const msg = extractResponseMessage(parsed, 'GetUserConfiguration');
      logger.debug(`[CategoryTools] Step 7: Extracted message, keys: ${Object.keys(msg).join(', ')}`);
      logger.debug(`[CategoryTools] Step 8: Message content (first 500 chars): ${JSON.stringify(msg).substring(0, 500)}`);
      
      logger.debug(`[CategoryTools] Step 9: Parsing category list`);
      const result = parseCategoryList(msg);
      logger.debug(`[CategoryTools] Step 10: Parsed ${result.categories.length} categories, lastSavedSession=${result.lastSavedSession}`);

      return result;
    } catch (error: any) {
      logger.error(`[CategoryTools] EXCEPTION CAUGHT: ${error.message}`);
      logger.error(`[CategoryTools] Error stack: ${error.stack}`);
      logger.error(`[CategoryTools] Error name: ${error.name}`);
      
      // If CategoryList doesn't exist, return empty list
      if (error.message?.includes('ErrorItemNotFound') || error.message?.includes('not found in the store')) {
        logger.debug(`[CategoryTools] CategoryList not found, returning empty list`);
        return { categories: [], lastSavedSession: 0, lastSavedTime: '' };
      }
      
      logger.error(`[CategoryTools] Re-throwing error`);
      throw error;
    }
  }

  /**
   * Get list of all categories from master list (public - returns simplified format)
   */
  async listCategories(mailbox?: string): Promise<{ categories: Category[] }> {
    const { categories } = await this.listCategoriesFull(mailbox);
    
    // Convert to simplified format for client
    const simplifiedCategories: Category[] = categories.map(cat => ({
      name: cat.name,
      color: getCategoryColorName(cat.color),
    }));

    return { categories: simplifiedCategories };
  }

  /**
   * Manage categories: add, remove, rename, change color
   */
  async manageCategories(args: {
    action: 'add' | 'remove' | 'rename' | 'change_color';
    category_name: string;
    new_name?: string;
    color?: string;
    mailbox?: string;
  }): Promise<any> {
    logger.debug(`[CategoryTools] manageCategories called with action: ${args.action}`);

    // Get current categories with session info (full format for internal use)
    const { categories, lastSavedSession, lastSavedTime } = await this.listCategoriesFull(args.mailbox);

    let updatedCategories = [...categories];

    switch (args.action) {
      case 'add': {
        // Check if category already exists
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
        if (index === -1) {
          throw new Error(`Category '${args.category_name}' not found`);
        }
        updatedCategories.splice(index, 1);
        break;
      }

      case 'rename': {
        if (!args.new_name) {
          throw new Error('new_name is required for rename action');
        }

        const category = categories.find(c => c.name === args.category_name);
        if (!category) {
          throw new Error(`Category '${args.category_name}' not found`);
        }

        if (categories.some(c => c.name === args.new_name)) {
          throw new Error(`Category '${args.new_name}' already exists`);
        }

        category.name = args.new_name;
        break;
      }

      case 'change_color': {
        if (!args.color) {
          throw new Error('color is required for change_color action');
        }

        const category = categories.find(c => c.name === args.category_name);
        if (!category) {
          throw new Error(`Category '${args.category_name}' not found`);
        }

        // Save old color before changing
        const oldColorCode = category.color;
        
        category.color = getCategoryColorCode(args.color);
        
        // Store old color for response
        (category as any)._oldColorCode = oldColorCode;
        break;
      }
    }

    // Save updated categories with incremented session
    const newLastSavedSession = lastSavedSession + 1;
    const newLastSavedTime = new Date().toISOString().replace(/\.\d{3}Z$/, '');
    
    const xmlData = buildCategoryListXml(updatedCategories, newLastSavedSession, newLastSavedTime);
    const base64Data = Buffer.from(xmlData, 'utf8').toString('base64');
    const soapBody = buildUpdateUserConfiguration(base64Data, args.mailbox);
    
    await this.client.send(soapBody, SOAP_ACTIONS.UpdateUserConfiguration);

    // Return appropriate response based on action
    switch (args.action) {
      case 'add': {
        const addedCategory = updatedCategories.find(c => c.name === args.category_name);
        return {
          category: {
            name: addedCategory!.name,
            color: getCategoryColorName(addedCategory!.color),
          }
        };
      }
      case 'remove':
        return { old_name: args.category_name };
      case 'rename':
        return { old_name: args.category_name, new_name: args.new_name };
      case 'change_color': {
        const updatedCategory = updatedCategories.find(c => c.name === args.category_name);
        const oldColorCode = (updatedCategory as any)._oldColorCode;
        return {
          name: args.category_name,
          old_color: getCategoryColorName(oldColorCode),
          new_color: getCategoryColorName(updatedCategory!.color),
        };
      }
    }
  }
}
