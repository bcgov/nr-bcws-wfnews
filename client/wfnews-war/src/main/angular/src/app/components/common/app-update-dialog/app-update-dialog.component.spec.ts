import { AppUpdateDialogComponent } from './app-update-dialog.component';

describe('AppUpdateDialogComponent', () => {
  let dialogRefSpy: any;
  let component: AppUpdateDialogComponent;

  beforeEach(() => {
    dialogRefSpy = jasmine.createSpyObj('MatDialogRef', ['close']);
    component = new AppUpdateDialogComponent(dialogRefSpy);
  });

  it('closes with "update" when Update Now is clicked', () => {
    component.updateNow();
    expect(dialogRefSpy.close).toHaveBeenCalledWith('update');
  });

  it('closes with "later" when Later is clicked', () => {
    component.later();
    expect(dialogRefSpy.close).toHaveBeenCalledWith('later');
  });
});
