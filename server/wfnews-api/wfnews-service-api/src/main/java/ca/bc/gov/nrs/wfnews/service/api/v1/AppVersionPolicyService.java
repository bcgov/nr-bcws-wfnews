package ca.bc.gov.nrs.wfnews.service.api.v1;

import org.springframework.transaction.annotation.Transactional;

import ca.bc.gov.nrs.common.service.ServiceException;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.AppVersionPolicyResource;
import ca.bc.gov.nrs.wfone.common.service.api.ValidationFailureException;
import ca.bc.gov.nrs.wfone.common.webade.authentication.WebAdeAuthentication;

public interface AppVersionPolicyService {
	AppVersionPolicyResource getAppVersionPolicy() throws ServiceException;

	@Transactional(readOnly = false, rollbackFor = Exception.class)
	AppVersionPolicyResource updateAppVersionPolicy(
			AppVersionPolicyResource policy,
			WebAdeAuthentication webAdeAuthentication) throws ValidationFailureException, ServiceException;
}
