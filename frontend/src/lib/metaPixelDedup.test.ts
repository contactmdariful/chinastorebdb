import {describe,it,expect} from 'vitest';
import {metaCommand} from './metaPixel';
describe('Meta browser command',()=>{
 it('sends PageView and shop events as standard events',()=>{for(const n of ['PageView','ViewContent','Search','AddToCart','InitiateCheckout'])expect(metaCommand(n)).toBe('track');});
 it('sends our own events as custom',()=>{expect(metaCommand('CheckoutFormComplete')).toBe('trackCustom');expect(metaCommand('OrderPlaced')).toBe('trackCustom');});
});
