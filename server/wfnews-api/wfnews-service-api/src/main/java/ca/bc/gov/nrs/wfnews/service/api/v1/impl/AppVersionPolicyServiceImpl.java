package ca.bc.gov.nrs.wfnews.service.api.v1.impl;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import ca.bc.gov.nrs.common.persistence.dao.DaoException;
import ca.bc.gov.nrs.common.service.ServiceException;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.AppVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.PlatformVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.persistence.v1.dao.AppVersionPolicyDao;
import ca.bc.gov.nrs.wfnews.persistence.v1.dto.AppVersionPolicyDto;
import ca.bc.gov.nrs.wfnews.service.api.v1.AppVersionPolicyService;
import ca.bc.gov.nrs.wfone.common.model.Message;
import ca.bc.gov.nrs.wfone.common.service.api.ValidationFailureException;
import ca.bc.gov.nrs.wfone.common.utils.MessageBuilder;
import ca.bc.gov.nrs.wfone.common.webade.authentication.WebAdeAuthentication;

public class AppVersionPolicyServiceImpl implements AppVersionPolicyService {
	private static final Logger logger = LoggerFactory.getLogger(AppVersionPolicyServiceImpl.class);

	private AppVersionPolicyDao appVersionPolicyDao;

	public void setAppVersionPolicyDao(AppVersionPolicyDao appVersionPolicyDao) {
		this.appVersionPolicyDao = appVersionPolicyDao;
	}

	@Override
	public AppVersionPolicyResource getAppVersionPolicy() throws ServiceException {
		try {
			List<AppVersionPolicyDto> rows = this.appVersionPolicyDao.selectAll();
			Map<String, AppVersionPolicyDto> byPlatform = new HashMap<>();
			if (rows != null) {
				for (AppVersionPolicyDto row : rows) {
					if (row.getPlatform() != null) {
						byPlatform.put(row.getPlatform().toUpperCase(), row);
					}
				}
			}

			AppVersionPolicyResource result = new AppVersionPolicyResource();
			result.setAndroid(toPlatformResource(byPlatform.get(AppVersionPolicyDto.PLATFORM_ANDROID)));
			result.setIos(toPlatformResource(byPlatform.get(AppVersionPolicyDto.PLATFORM_IOS)));
			return result;
		} catch (DaoException e) {
			throw new ServiceException(e.getMessage(), e);
		}
	}

	@Override
	public AppVersionPolicyResource updateAppVersionPolicy(
			AppVersionPolicyResource policy,
			WebAdeAuthentication webAdeAuthentication) throws ValidationFailureException, ServiceException {
		logger.debug("<updateAppVersionPolicy");

		List<Message> errors = validatePolicy(policy);
		if (!errors.isEmpty()) {
			throw new ValidationFailureException(errors);
		}

		String userId = (webAdeAuthentication != null
				&& webAdeAuthentication.getUserId() != null
				&& !webAdeAuthentication.getUserId().trim().isEmpty())
						? webAdeAuthentication.getUserId()
						: "SYSTEM";
		Date now = new Date();

		try {
			if (policy.getAndroid() != null) {
				upsertPlatform(AppVersionPolicyDto.PLATFORM_ANDROID, policy.getAndroid(), userId, now);
			}
			if (policy.getIos() != null) {
				upsertPlatform(AppVersionPolicyDto.PLATFORM_IOS, policy.getIos(), userId, now);
			}
		} catch (DaoException e) {
			throw new ServiceException(e.getMessage(), e);
		}

		AppVersionPolicyResource result = getAppVersionPolicy();
		logger.debug(">updateAppVersionPolicy");
		return result;
	}

	private PlatformVersionPolicyResource toPlatformResource(AppVersionPolicyDto dto) {
		Integer latest = dto != null && dto.getLatestBuild() != null ? dto.getLatestBuild() : 0;
		Integer minimum = dto != null && dto.getMinimumBuild() != null ? dto.getMinimumBuild() : 0;
		return new PlatformVersionPolicyResource(latest, minimum);
	}

	private void upsertPlatform(
			String platform,
			PlatformVersionPolicyResource input,
			String userId,
			Date now) throws DaoException {
		AppVersionPolicyDto existing = this.appVersionPolicyDao.fetch(platform);
		if (existing != null) {
			existing.setLatestBuild(input.getLatestBuild());
			existing.setMinimumBuild(input.getMinimumBuild());
			existing.setUpdateUser(userId);
			existing.setUpdateDate(now);
			this.appVersionPolicyDao.update(existing);
		} else {
			AppVersionPolicyDto dto = new AppVersionPolicyDto();
			dto.setPlatform(platform);
			dto.setLatestBuild(input.getLatestBuild());
			dto.setMinimumBuild(input.getMinimumBuild());
			dto.setRevisionCount(0L);
			dto.setCreateUser(userId);
			dto.setCreateDate(now);
			dto.setUpdateUser(userId);
			dto.setUpdateDate(now);
			this.appVersionPolicyDao.insert(dto);
		}
	}

	private List<Message> validatePolicy(AppVersionPolicyResource policy) {
		List<Message> errors = new ArrayList<>();
		if (policy == null || (policy.getAndroid() == null && policy.getIos() == null)) {
			errors.add(new MessageBuilder(
					"appVersionPolicy",
					"appVersionPolicy.required",
					"At least one platform policy (android or ios) must be provided.").getMessage());
			return errors;
		}

		if (policy.getAndroid() != null) {
			validatePlatform("android", policy.getAndroid(), errors);
		}
		if (policy.getIos() != null) {
			validatePlatform("ios", policy.getIos(), errors);
		}
		return errors;
	}

	private void validatePlatform(
			String path,
			PlatformVersionPolicyResource platform,
			List<Message> errors) {
		Integer latest = platform.getLatestBuild();
		Integer minimum = platform.getMinimumBuild();

		if (latest == null || latest < 0) {
			errors.add(new MessageBuilder(
					path + ".latestBuild",
					"appVersionPolicy.latestBuild.invalid",
					path + ".latestBuild must be a non-negative integer.").getMessage());
		}

		if (minimum == null || minimum < 0) {
			errors.add(new MessageBuilder(
					path + ".minimumBuild",
					"appVersionPolicy.minimumBuild.invalid",
					path + ".minimumBuild must be a non-negative integer.").getMessage());
		}

		if (latest != null && minimum != null && latest > 0 && minimum > latest) {
			errors.add(new MessageBuilder(
					path + ".minimumBuild",
					"appVersionPolicy.minimumBuild.exceedsLatest",
					path + ".minimumBuild cannot exceed latestBuild when latestBuild > 0.").getMessage());
		}
	}
}
